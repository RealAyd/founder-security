import { and, desc, eq, getTableColumns, inArray, isNull, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { team as reviewers } from '../../shared/brand.ts';
import { listOf } from '../../shared/dates.ts';
import {
  email, FINDING_MOVES, FINDING_STATUS, findingInput, incidentInput, messageInput, REQUEST_KINDS, REQUEST_STATUS, requestMoves, requestUpdate, STAFF_ROLES, type StaffRole,
} from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, iso, notFound, Problem, requireRecent, signedIn, staffOnly, staffRole } from '../lib/http.ts';
import { tryMail } from '../lib/mail.ts';
import { loadWorkspace, syncTasks } from '../lib/workspace.ts';
import { actorName, addNote, audit, type By, changedSince, recordPage, run, type Statement, still } from '../lib/write.ts';
import { markPaid, markRefunded, orderName } from './billing.ts';

/**
 * Our own side. Staff see the work they have been asked to do, not the customer's
 * register. Looking inside a workspace needs the customer's permission, which
 * has an end date and leaves an entry in the customer's own record.
 */

const activeGrant = (businessId: string) => and(eq(t.supportGrants.businessId, businessId), isNull(t.supportGrants.revokedAt), sql`${t.supportGrants.expiresAt} > ${iso()}`);

/**
 * Changes something a customer can see: recorded in their log, reflected in their action plan, and they are told.
 * The entry carries what has to be true at the moment it's saved, so two of us can't act on the same step at once.
 */
async function change(c: Ctx, businessId: string, statements: Statement[], note?: { title: string; link: string }) {
  const db = c.get('db');
  const managers = note ? await db.select({ userId: t.users.id, email: t.users.email }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId))
    .where(and(eq(t.memberships.businessId, businessId), inArray(t.memberships.role, ['owner', 'admin']))) : [];
  await run(c, [...statements, ...managers.map((m) => db.insert(t.notifications).values({ id: newId('ntf'), businessId, userId: m.userId, title: note!.title, link: note!.link }))], changedSince());
  const [business] = await db.select().from(t.businesses).where(eq(t.businesses.id, businessId)).limit(1);
  if (business) await syncTasks(db, await loadWorkspace(db, business, { userId: '', role: 'owner' }), null);
  if (note) {
    // Even the address in the email is neutral. Notifications has the title and the link.
    c.executionCtx.waitUntil(tryMail(c.env, managers.map((m) => ({
      to: m.email, subject: 'There is an update from our team', lines: ['We have updated something you asked us to help with.', 'We leave the details out of emails. Sign in to read it.'], button: { label: 'See the update', path: '/app/notifications' },
    }))));
  }
  return c.json({ ok: true });
}

async function request(c: Ctx, id = c.req.param('id') ?? '') {
  const [row] = await c.get('db').select().from(t.requests).where(eq(t.requests.id, id)).limit(1);
  if (!row) throw notFound('That request');
  return row;
}
async function finding(c: Ctx) {
  const [row] = await c.get('db').select().from(t.findings).where(eq(t.findings.id, c.req.param('id') ?? '')).limit(1);
  if (!row) throw notFound('That finding');
  return row;
}
const forCustomer = (businessId: string) => ({ businessId, staff: true });
/**
 * Drafts are ours until they are published, so they go in our own record and not the customer's. That record outlives
 * the customer, so it's given the id of a draft or a customer and never the name.
 */
const forUs = { businessId: null, staff: true };
const us = (c: Ctx): By => ({ actorId: c.get('user').id, actor: actorName(c), staff: true });
/** The version somebody read is the one that's there now. */
const unchanged = (row: { id: string; updatedAt: string }) => sql`exists (select 1 from findings where id = ${row.id} and updated_at = ${row.updatedAt})`;
const readsFindings = (c: Ctx) => c.get('staffRole') !== 'support';
/** The steps of a finding where the customer is waiting for one of us. */
const OUR_TURN = (Object.keys(FINDING_MOVES) as (keyof typeof FINDING_MOVES)[]).filter((s) => FINDING_MOVES[s].some((m) => m.by === 'us'));
/** An invoice is a promise to pay. A card payment that was started and abandoned is not. */
const invoiced = (requestId: string) => and(eq(t.orders.requestId, requestId), eq(t.orders.method, 'invoice'), eq(t.orders.status, 'pending'));

export const staffRoutes = new Hono<App>().use(signedIn, staffOnly)

  .get('/', async (c) => {
    const db = c.get('db');
    const count = sql<number>`count(*)`;
    const [requests, unpublished, enquiries, invoices, incidents, customers] = await db.batch([
      db.select({ status: t.requests.status, n: count }).from(t.requests).groupBy(t.requests.status),
      db.select({ n: count }).from(t.findings).where(isNull(t.findings.publishedAt)),
      db.select({ n: count }).from(t.enquiries).where(eq(t.enquiries.status, 'new')),
      db.select({ n: count }).from(t.orders).where(and(eq(t.orders.status, 'pending'), eq(t.orders.method, 'invoice'))),
      db.select({ n: count }).from(t.incidents).where(sql`${t.incidents.status} != 'resolved'`),
      db.select({ n: count }).from(t.businesses),
    ]);
    return c.json({
      role: c.get('staffRole'), requests: Object.fromEntries(requests.map((r) => [r.status, r.n])),
      toCheck: unpublished[0]!.n, enquiries: enquiries[0]!.n, invoices: invoices[0]!.n, incidents: incidents[0]!.n, customers: customers[0]!.n,
    });
  })

  /* ---------- The queue, scopes and messages ---------- */
  .get('/requests', async (c) => {
    const rows = await c.get('db').select({
      id: t.requests.id, business: t.businesses.name, kind: t.requests.kind, status: t.requests.status, timing: t.requests.timing, assignedTo: t.requests.assignedTo, reviewer: t.requests.reviewer,
      quotePence: t.requests.quotePence, paidAt: t.requests.paidAt, createdAt: t.requests.createdAt, assignee: t.users.name,
      toCheck: sql<number>`(select count(*) from findings f where f.request_id = ${t.requests.id} and f.published_at is null)`,
      toMove: sql<number>`(select count(*) from findings f where f.request_id = ${t.requests.id} and f.published_at is not null and f.status in (${sql.join(OUR_TURN.map((s) => sql`${s}`), sql`, `)}))`,
      invoiced: sql<boolean>`exists (select 1 from orders o where o.request_id = ${t.requests.id} and o.method = 'invoice' and o.status = 'pending')`.mapWith(Boolean),
      waiting: sql<boolean>`coalesce((select m.staff = 0 from request_messages m where m.request_id = ${t.requests.id} order by m.at desc limit 1), 0)`.mapWith(Boolean),
    }).from(t.requests).innerJoin(t.businesses, eq(t.businesses.id, t.requests.businessId)).leftJoin(t.users, eq(t.users.id, t.requests.assignedTo)).orderBy(desc(t.requests.createdAt)).limit(300);
    return c.json({ requests: rows });
  })
  .get('/requests/:id', async (c) => {
    const row = await request(c);
    const db = c.get('db');
    const [business, project, messages, findings, team, grants, invoices] = await db.batch([
      db.select({ id: t.businesses.id, name: t.businesses.name, plan: t.businesses.plan }).from(t.businesses).where(eq(t.businesses.id, row.businessId)),
      db.select({ id: t.projects.id, name: t.projects.name, kind: t.projects.kind, url: t.projects.url, description: t.projects.description }).from(t.projects).where(and(eq(t.projects.id, row.projectId ?? ''), eq(t.projects.businessId, row.businessId))),
      db.select().from(t.messages).where(eq(t.messages.requestId, row.id)).orderBy(t.messages.at),
      db.select({ ...getTableColumns(t.findings), author: t.users.name }).from(t.findings).leftJoin(t.users, eq(t.users.id, t.findings.writtenBy)).where(eq(t.findings.requestId, row.id)).orderBy(desc(t.findings.createdAt)),
      db.select({ id: t.users.id, name: t.users.name, role: t.staff.role }).from(t.staff).innerJoin(t.users, eq(t.users.id, t.staff.userId)),
      db.select({ expiresAt: t.supportGrants.expiresAt }).from(t.supportGrants).where(activeGrant(row.businessId)),
      db.select({ id: t.orders.id }).from(t.orders).where(invoiced(row.id)),
    ]);
    return c.json({
      request: row, business: business[0], project: project[0] ?? null, messages, staff: team, reviewers: reviewers.map((r) => r.name), grantUntil: grants[0]?.expiresAt ?? null, invoiced: invoices.length > 0,
      // What's wrong with a customer's application is only for the people who review it. Everybody else sees how far it has got.
      findings: readsFindings(c) ? findings : [], progress: findings.map(({ status, publishedAt }) => ({ status, publishedAt })),
    });
  })
  .put('/requests/:id', staffRole('reviewer'), async (c) => {
    const row = await request(c);
    const input = await body(c, requestUpdate);
    const db = c.get('db');
    if (input.assignedTo) {
      const [colleague] = await db.select({ id: t.staff.userId }).from(t.staff).where(eq(t.staff.userId, input.assignedTo)).limit(1);
      if (!colleague) throw new Problem(422, 'unknown_reference', 'Choose a member of staff.');
    }
    const agreed = !['requested', 'scoping'].includes(row.status);
    if (agreed && (input.scopeText !== row.scopeText || input.quotePence !== row.quotePence || input.reviewer !== row.reviewer)) {
      throw new Problem(409, 'already_sent', 'The customer has been sent this scope. Move the request back to agreeing the scope before you change it.');
    }
    return change(c, row.businessId, [audit(c, 'request.update', REQUEST_KINDS[row.kind], { ...forCustomer(row.businessId), onlyIf: still(t.requests, row.id, row.status) }), db.update(t.requests).set(input).where(eq(t.requests.id, row.id))]);
  })
  .post('/requests/:id/move', staffRole('reviewer'), async (c) => {
    const row = await request(c);
    const { to } = await body(c, z.object({ to: z.enum(Object.keys(REQUEST_STATUS) as [keyof typeof REQUEST_STATUS]) }));
    if (!requestMoves(row).includes(to)) throw new Problem(409, 'wrong_step', 'That isn’t the next step for this request.');
    if (to === 'quoted') {
      const missing = [row.scopeText.length < 40 && 'what will and won’t be looked at', row.quotePence === null && 'a price', !row.reviewer && 'who will do the work'].filter((x) => x !== false);
      if (missing.length) throw new Problem(422, 'invalid', `Save ${listOf(missing)} before you send the quote.`);
      if (/\[[^\]]+\]/.test(row.scopeText)) throw new Problem(422, 'invalid', 'Fill in the parts of the scope that are still in square brackets, then save it.');
      if (row.kind === 'review' && !reviewers.some((r) => r.name === row.reviewer)) throw new Problem(422, 'unknown_reviewer', 'A review needs a named reviewer who is listed on the team page.');
    }
    if (to === 'active' && row.quotePence && !row.paidAt) {
      const [order] = await c.get('db').select({ id: t.orders.id }).from(t.orders).where(invoiced(row.id)).limit(1);
      if (!order) throw new Problem(409, 'not_paid', 'The customer hasn’t paid or asked for an invoice yet.');
    }
    const db = c.get('db');
    // Going back to the scope means the customer has to approve it again.
    const values = { status: to, ...(to === 'scoping' ? { authorisedAt: null, authorisedBy: null } : {}) };
    return change(c, row.businessId, [
      // Including the scope, price and payment that were just checked, in case one of them is changing right now.
      audit(c, 'request.update', `${REQUEST_KINDS[row.kind]} (${REQUEST_STATUS[to]})`, { ...forCustomer(row.businessId), onlyIf: sql`exists (select 1 from service_requests where id = ${row.id} and status = ${row.status} and scope_text = ${row.scopeText} and quote_pence is ${row.quotePence} and paid_at is ${row.paidAt} and reviewer = ${row.reviewer})` }),
      db.update(t.requests).set(values).where(eq(t.requests.id, row.id)),
      // Nobody pays for work that was called off.
      ...(to === 'closed' && row.status !== 'delivered' ? [db.update(t.orders).set({ status: 'cancelled' }).where(invoiced(row.id))] : []),
    ], { title: to === 'quoted' ? 'A quote is ready for you to read' : `Your request is now: ${REQUEST_STATUS[to]}`, link: `/app/help/${row.id}` });
  })
  .post('/requests/:id/messages', async (c) => {
    const row = await request(c);
    const input = await body(c, messageInput);
    return change(c, row.businessId, [
      c.get('db').insert(t.messages).values({ id: newId('msg'), businessId: row.businessId, requestId: row.id, from: actorName(c), staff: true, body: input.body }),
      audit(c, 'request.message', REQUEST_KINDS[row.kind], forCustomer(row.businessId)),
    ], { title: 'You have a new message from our team', link: `/app/help/${row.id}` });
  })

  /* ---------- Findings: written by one person, checked by another ---------- */
  .post('/requests/:id/findings', staffRole('reviewer'), async (c) => {
    const row = await request(c);
    if (!['active', 'delivered'].includes(row.status)) throw new Problem(409, 'not_started', 'Findings can only be written once the customer has approved the work and it has started.');
    const input = await body(c, findingInput.omit({ projectId: true }));
    const id = newId('fnd');
    await run(c, [c.get('db').insert(t.findings).values({ id, businessId: row.businessId, requestId: row.id, projectId: row.projectId, writtenBy: c.get('user').id, ...input }), audit(c, 'finding.draft', id, { ...forUs, onlyIf: still(t.requests, row.id, row.status) })], changedSince());
    return c.json({ id });
  })
  .put('/findings/:id', staffRole('reviewer'), async (c) => {
    const row = await finding(c);
    if (row.publishedAt) throw new Problem(409, 'published', 'The customer can already see this finding. Withdraw it first if it is wrong.');
    const input = await body(c, findingInput.omit({ projectId: true }));
    // Whoever changes the words becomes the author, so nobody can edit a finding and then approve their own edit.
    await run(c, [audit(c, 'finding.edit', row.id, { ...forUs, onlyIf: unchanged(row) }), c.get('db').update(t.findings).set({ ...input, writtenBy: c.get('user').id, updatedAt: iso() }).where(eq(t.findings.id, row.id))], changedSince());
    return c.json({ id: row.id });
  })
  .post('/findings/:id/publish', staffRole('reviewer'), async (c) => {
    const row = await finding(c);
    if (row.publishedAt) throw new Problem(409, 'published', 'This finding is already published.');
    if (row.writtenBy === c.get('user').id) throw new Problem(403, 'second_person', 'Someone other than the author has to check a finding before the customer sees it.');
    // The version being published must be the one that was read, not something edited a moment ago.
    const { updatedAt } = await body(c, z.object({ updatedAt: z.string().max(40) }));
    if (updatedAt !== row.updatedAt) throw new Problem(409, 'changed', 'This finding has changed since you opened it. Read it again before you publish it.');
    const now = iso();
    return change(c, row.businessId, [
      audit(c, 'finding.publish', row.title, { ...forCustomer(row.businessId), onlyIf: unchanged(row) }),
      c.get('db').update(t.findings).set({ publishedAt: now, publishedBy: c.get('user').id, updatedAt: now }).where(eq(t.findings.id, row.id)),
    ], { title: 'A review finding is ready for you to read', link: `/app/help/findings/${row.id}` });
  })
  .post('/findings/:id/withdraw', staffRole('reviewer'), async (c) => {
    const row = await finding(c);
    if (!row.publishedAt) throw new Problem(409, 'not_published', 'The customer can’t see this finding yet.');
    const db = c.get('db');
    return change(c, row.businessId, [
      audit(c, 'finding.withdraw', row.title, { ...forCustomer(row.businessId), onlyIf: unchanged(row) }),
      db.update(t.findings).set({ publishedAt: null, publishedBy: null, updatedAt: iso() }).where(eq(t.findings.id, row.id)),
      db.delete(t.tasks).where(and(eq(t.tasks.businessId, row.businessId), eq(t.tasks.ruleKey, `finding:${row.id}`), sql`${t.tasks.status} != 'done'`)),
    ], { title: 'We have withdrawn a finding while we check it again', link: row.requestId ? `/app/help/${row.requestId}` : '/app/help' });
  })
  .post('/findings/:id/move', staffRole('reviewer'), async (c) => {
    const row = await finding(c);
    if (!row.publishedAt) throw new Problem(409, 'not_published', 'Publish the finding first.');
    const input = await body(c, z.object({ to: z.enum(Object.keys(FINDING_STATUS) as [keyof typeof FINDING_STATUS]), note: z.string().trim().max(2000).default('') }));
    const move = FINDING_MOVES[row.status].find((m) => m.to === input.to && m.by === 'us');
    if (!move) throw new Problem(409, 'wrong_step', 'That isn’t the next step for this finding.');
    if (move.needs && input.note.length < 10) throw new Problem(422, 'invalid', 'Say what you tested and what you saw.', { fields: { note: 'Say what you tested and what you saw.' } });
    return change(c, row.businessId, [
      audit(c, 'finding.update', `${row.title} (${FINDING_STATUS[input.to]})`, { ...forCustomer(row.businessId), onlyIf: unchanged(row) }),
      c.get('db').update(t.findings).set({ status: input.to, verification: addNote(c, row.verification, input.note), updatedAt: iso() }).where(eq(t.findings.id, row.id)),
    ], { title: `A review finding is now: ${FINDING_STATUS[input.to]}`, link: `/app/help/findings/${row.id}` });
  })
  .delete('/findings/:id', staffRole('reviewer'), async (c) => {
    const row = await finding(c);
    if (row.publishedAt) throw new Problem(409, 'published', 'Withdraw the finding before you delete it.');
    await run(c, [audit(c, 'finding.delete', row.id, { ...forUs, onlyIf: unchanged(row) }), c.get('db').delete(t.findings).where(eq(t.findings.id, row.id))], changedSince());
    return c.json({ ok: true });
  })

  /* ---------- Customers ---------- */
  .get('/customers', staffRole('support'), async (c) => {
    const q = (c.req.query('q') ?? '').trim().toLowerCase().slice(0, 80);
    const rows = await c.get('db').select({ id: t.businesses.id, name: t.businesses.name, plan: t.businesses.plan, createdAt: t.businesses.createdAt }).from(t.businesses)
      .where(q ? or(sql`instr(lower(${t.businesses.name}), ${q}) > 0`, sql`${t.businesses.id} in (select m.business_id from memberships m join users u on u.id = m.user_id where u.email = ${q})`) : undefined)
      .orderBy(desc(t.businesses.createdAt)).limit(100);
    return c.json({ customers: rows });
  })
  .get('/customers/:id', staffRole('support'), async (c) => {
    const db = c.get('db');
    const id = c.req.param('id');
    const [business, members, requests, orders, grants] = await db.batch([
      db.select({ id: t.businesses.id, name: t.businesses.name, plan: t.businesses.plan, createdAt: t.businesses.createdAt }).from(t.businesses).where(eq(t.businesses.id, id)),
      db.select({ name: t.users.name, email: t.users.email, role: t.memberships.role }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId)).where(and(eq(t.memberships.businessId, id), inArray(t.memberships.role, ['owner', 'admin']))),
      db.select({ id: t.requests.id, kind: t.requests.kind, status: t.requests.status, createdAt: t.requests.createdAt }).from(t.requests).where(eq(t.requests.businessId, id)).orderBy(desc(t.requests.createdAt)),
      db.select().from(t.orders).where(eq(t.orders.businessId, id)).orderBy(desc(t.orders.createdAt)),
      db.select({ expiresAt: t.supportGrants.expiresAt, reason: t.supportGrants.reason }).from(t.supportGrants).where(activeGrant(id)),
    ]);
    if (!business[0]) throw notFound('That customer');
    await run(c, [audit(c, 'staff.customer', id, forUs)]);
    return c.json({ business: business[0], members, requests, orders: orders.map((o) => ({ id: o.id, name: orderName(o), pence: o.pence, status: o.status, createdAt: o.createdAt })), grant: grants[0] ?? null });
  })
  .get('/customers/:id/workspace', staffRole('support', 'reviewer'), async (c) => {
    const db = c.get('db');
    const [row] = await db.select({ business: t.businesses, until: t.supportGrants.expiresAt }).from(t.businesses).innerJoin(t.supportGrants, eq(t.supportGrants.businessId, t.businesses.id))
      .where(and(eq(t.businesses.id, c.req.param('id')), activeGrant(c.req.param('id')))).limit(1);
    if (!row) throw new Problem(403, 'no_permission', 'This customer hasn’t given us permission to look, or it has run out. They can allow it in Settings, under Privacy and data.');
    // Written before anything is read, so there is no way to look without leaving a trace.
    await run(c, [audit(c, 'support.view', '', forCustomer(row.business.id))]);
    // What the team ask each other isn't something we need, so it isn't sent.
    return c.json({ workspace: { ...await loadWorkspace(db, row.business, { userId: c.get('user').id, role: 'viewer' }), approvals: [] }, until: row.until });
  })

  /* ---------- Enquiries and orders ---------- */
  .get('/enquiries', staffRole('support'), async (c) => c.json({ enquiries: await c.get('db').select().from(t.enquiries).orderBy(sql`${t.enquiries.status} = 'closed'`, desc(t.enquiries.createdAt)).limit(300) }))
  .patch('/enquiries/:id', staffRole('support'), async (c) => {
    const { status } = await body(c, z.object({ status: z.enum(['new', 'replied', 'closed']) }));
    const id = c.req.param('id');
    await run(c, [audit(c, 'enquiry.update', status, { ...forUs, onlyIf: still(t.enquiries, id) }), c.get('db').update(t.enquiries).set({ status }).where(eq(t.enquiries.id, id))], notFound('That enquiry'));
    return c.json({ ok: true });
  })
  .delete('/enquiries/:id', staffRole('support'), async (c) => {
    const id = c.req.param('id');
    await run(c, [audit(c, 'enquiry.delete', '', { ...forUs, onlyIf: still(t.enquiries, id) }), c.get('db').delete(t.enquiries).where(eq(t.enquiries.id, id))], notFound('That enquiry'));
    return c.json({ ok: true });
  })
  .get('/orders', staffRole('support'), async (c) => {
    const rows = await c.get('db').select({ order: t.orders, business: t.businesses.name, email: t.users.email }).from(t.orders).innerJoin(t.businesses, eq(t.businesses.id, t.orders.businessId)).leftJoin(t.users, eq(t.users.id, t.orders.orderedBy)).orderBy(desc(t.orders.createdAt)).limit(300);
    return c.json({ orders: rows.map(({ order: o, business, email: contact }) => ({ id: o.id, business, contact, name: orderName(o), pence: o.pence, method: o.method, status: o.status, createdAt: o.createdAt, paidAt: o.paidAt })) });
  })
  .post('/orders/:id/paid', staffRole('support'), async (c) => {
    requireRecent(c);
    const row = await order(c);
    if (row.method !== 'invoice' || row.status !== 'pending') throw new Problem(409, 'wrong_step', 'Only an unpaid invoice can be marked as paid.');
    if (!(await markPaid(c.get('db'), row, us(c)))) throw changedSince();
    return c.json({ ok: true });
  })
  .post('/orders/:id/refunded', staffRole(), async (c) => {
    requireRecent(c);
    if (!(await markRefunded(c.get('db'), await order(c), us(c)))) throw new Problem(409, 'wrong_step', 'Only a paid order can be refunded.');
    return c.json({ ok: true });
  })

  /* ---------- Incidents, our own log, and who works here ---------- */
  .get('/incidents', staffRole(), async (c) => c.json({ incidents: await c.get('db').select().from(t.incidents).orderBy(desc(t.incidents.discoveredAt)).limit(200) }))
  .post('/incidents', staffRole(), async (c) => {
    const input = await body(c, incidentInput);
    const id = newId('inc');
    await run(c, [c.get('db').insert(t.incidents).values({ id, createdBy: c.get('user').id, ...input, closedAt: input.status === 'resolved' ? iso() : null }), audit(c, 'incident.create', input.title, forUs)]);
    return c.json({ id });
  })
  .put('/incidents/:id', staffRole(), async (c) => {
    const input = await body(c, incidentInput);
    const id = c.req.param('id');
    await run(c, [audit(c, 'incident.update', input.title, { ...forUs, onlyIf: still(t.incidents, id) }), c.get('db').update(t.incidents).set({ ...input, updatedAt: iso(), closedAt: input.status === 'resolved' ? iso() : null }).where(eq(t.incidents.id, id))], notFound('That incident'));
    return c.json({ id });
  })
  /** What our own people have done, and the orders we keep after a customer has gone. Customers' own activity is not shown here. */
  .get('/record', staffRole(), async (c) => c.json(await recordPage(c, or(eq(t.auditLog.staff, true), isNull(t.auditLog.businessId))!, { ours: true })))
  .get('/team', staffRole(), async (c) => c.json({
    staff: await c.get('db').select({ userId: t.users.id, name: t.users.name, email: t.users.email, role: t.staff.role, since: t.staff.createdAt, lastSeenAt: t.users.lastSeenAt, passkeyOnly: t.users.passkeyOnly }).from(t.staff).innerJoin(t.users, eq(t.users.id, t.staff.userId)).orderBy(t.staff.createdAt),
  }))
  .post('/team', staffRole(), async (c) => {
    requireRecent(c);
    const input = await body(c, z.object({ email, role: staffRoles }));
    const db = c.get('db');
    const [user] = await db.select({ id: t.users.id, name: t.users.name, email: t.users.email }).from(t.users).where(eq(t.users.email, input.email)).limit(1);
    if (!user) throw new Problem(404, 'no_account', 'Nobody has signed in with that address yet. Ask them to sign in once, then add them.');
    await run(c, [
      audit(c, 'staff.add', `${user.name || user.email} (${STAFF_ROLES[input.role].label})`, { ...forUs, onlyIf: sql`not exists (select 1 from staff where user_id = ${user.id})` }),
      db.insert(t.staff).values({ userId: user.id, role: input.role }),
    ], new Problem(409, 'already_there', 'That person already has staff access.'));
    return c.json({ ok: true });
  })
  .patch('/team/:user', staffRole(), async (c) => {
    requireRecent(c);
    const { role } = await body(c, z.object({ role: staffRoles }));
    return changeStaff(c, (db, id) => db.update(t.staff).set({ role }).where(eq(t.staff.userId, id)), 'staff.role', role);
  })
  .delete('/team/:user', staffRole(), async (c) => {
    requireRecent(c);
    return changeStaff(c, (db, id) => db.delete(t.staff).where(eq(t.staff.userId, id)), 'staff.remove');
  });

const staffRoles = z.enum(Object.keys(STAFF_ROLES) as [StaffRole, ...StaffRole[]]);

async function order(c: Ctx) {
  const [row] = await c.get('db').select().from(t.orders).where(eq(t.orders.id, c.req.param('id') ?? '')).limit(1);
  if (!row) throw notFound('That order');
  return row;
}

async function changeStaff(c: Ctx, make: (db: App['Variables']['db'], id: string) => Statement, action: 'staff.role' | 'staff.remove', role?: StaffRole) {
  const db = c.get('db');
  const id = c.req.param('user') ?? '';
  // You cannot change yourself, which also means there is always an administrator left.
  if (id === c.get('user').id) throw new Problem(409, 'yourself', 'Ask another administrator to change your own access.');
  const [user] = await db.select({ name: t.users.name, email: t.users.email }).from(t.staff).innerJoin(t.users, eq(t.users.id, t.staff.userId)).where(eq(t.staff.userId, id)).limit(1);
  if (!user) throw notFound('That person');
  await run(c, [
    // Checked as it's saved, so two administrators can't remove each other at once and leave nobody in charge.
    audit(c, action, `${user.name || user.email}${role ? ` to ${STAFF_ROLES[role].label}` : ''}`, { ...forUs, onlyIf: sql`exists (select 1 from staff where user_id = ${c.get('user').id} and role = 'admin')` }),
    make(db, id),
  ], new Problem(403, 'not_allowed', 'You’re not an administrator any more.'));
  return c.json({ ok: true });
}
