import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { FINDING_MOVES, FINDING_STATUS, messageInput, REQUEST_KINDS, requestInput } from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, iso, managers, notFound, only, owners, Problem, requireRecent } from '../lib/http.ts';
import { actorName, audit, commit, mustBelong, notify } from '../lib/write.ts';
import { placeOrder, tellStaff } from './billing.ts';
import { assignable } from './tasks.ts';

async function request(c: Ctx) {
  const [row] = await c.get('db').select().from(t.requests).where(and(eq(t.requests.id, c.req.param('id') ?? ''), eq(t.requests.businessId, c.get('business').id))).limit(1);
  if (!row) throw notFound('That request');
  return row;
}

export const requests = new Hono<App>().use(managers)
  .post('/', async (c) => {
    const input = await body(c, requestInput);
    if (input.kind === 'review' && !input.scopes.length) throw new Problem(422, 'invalid', 'Choose at least one thing for us to look at.', { fields: { scopes: 'Choose at least one thing for us to look at.' } });
    await mustBelong(c, { projects: [input.projectId] });
    const id = newId('req');
    const res = await commit(c, [c.get('db').insert(t.requests).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'request.create', REQUEST_KINDS[input.kind])], { id });
    c.executionCtx.waitUntil(tellStaff(c.env, c.get('db'), 'A customer has asked for help', 'There is a new request in the queue.', `/app/staff/requests/${id}`));
    return res;
  })
  .post('/:id/messages', async (c) => {
    const row = await request(c);
    if (row.status === 'closed') throw new Problem(409, 'closed', 'This request is closed. Start a new one.');
    const { body: text } = await body(c, messageInput);
    const res = await commit(c, [
      c.get('db').insert(t.messages).values({ id: newId('msg'), businessId: c.get('business').id, requestId: row.id, from: actorName(c), body: text }),
      audit(c, 'request.message', REQUEST_KINDS[row.kind]),
    ]);
    c.executionCtx.waitUntil(tellStaff(c.env, c.get('db'), 'A customer replied', 'There is a new message on a request.', `/app/staff/requests/${row.id}`));
    return res;
  })
  /** The customer agrees what will be looked at, what will not, who will do it and what it costs. Nothing starts before this. */
  .post('/:id/authorise', owners, async (c) => {
    requireRecent(c);
    const row = await request(c);
    if (row.status !== 'quoted' || row.quotePence === null) throw new Problem(409, 'not_ready', 'There is no quote waiting for you.');
    const input = await body(c, z.object({ scopeText: z.string(), quotePence: z.number().int(), permission: z.literal(true, 'Confirm that you are allowed to authorise this work.') }));
    // If we changed the scope or price while this page was open, the customer has to read the new version first.
    if (input.scopeText !== row.scopeText || input.quotePence !== row.quotePence) throw new Problem(409, 'changed', 'The quote has changed since you opened it. Read it again before you approve it.');
    const db = c.get('db');
    const [changed] = await db.update(t.requests).set({ status: 'authorised', authorisedAt: iso(), authorisedBy: c.get('user').id }).where(and(eq(t.requests.id, row.id), eq(t.requests.status, 'quoted'))).returning({ id: t.requests.id });
    if (!changed) throw new Problem(409, 'not_ready', 'There is no quote waiting for you.');
    return commit(c, [audit(c, 'request.authorise', REQUEST_KINDS[row.kind])]);
  })
  .post('/:id/pay', owners, async (c) => {
    const row = await request(c);
    if (!row.authorisedAt || !row.quotePence || row.paidAt) throw new Problem(409, 'not_ready', 'There is nothing to pay for this request.');
    const [open] = await c.get('db').select({ id: t.orders.id }).from(t.orders).where(and(eq(t.orders.requestId, row.id), eq(t.orders.status, 'pending'), eq(t.orders.method, 'invoice'))).limit(1);
    if (open) throw new Problem(409, 'invoice_sent', 'You have already asked for an invoice for this.');
    return c.json(await placeOrder(c, { item: row.kind, pence: row.quotePence, requestId: row.id, back: `/app/help/${row.id}` }));
  })
  .post('/:id/withdraw', async (c) => {
    const row = await request(c);
    if (!['requested', 'scoping', 'quoted'].includes(row.status)) throw new Problem(409, 'too_late', 'Work has been agreed, so send us a message instead.');
    return commit(c, [c.get('db').update(t.requests).set({ status: 'closed' }).where(eq(t.requests.id, row.id)), audit(c, 'request.cancel', REQUEST_KINDS[row.kind])]);
  });

export const findings = new Hono<App>().use(only('owner', 'admin', 'contributor'))
  .post('/:id/move', async (c) => {
    const row = await finding(c);
    const input = await body(c, z.object({ to: z.enum(Object.keys(FINDING_STATUS) as [keyof typeof FINDING_STATUS]), note: z.string().trim().max(1000).default('') }));
    const move = FINDING_MOVES[row.status].find((m) => m.to === input.to && m.by === 'you');
    if (!move) throw new Problem(409, 'wrong_step', 'That isn’t the next step for this finding.');
    if (move.managersOnly && c.get('role') === 'contributor') throw new Problem(403, 'not_allowed', 'An owner or administrator needs to decide this.');
    if (move.needs === 'note' && input.note.length < 10) throw new Problem(422, 'invalid', 'Say why you are accepting this risk, for the record.', { fields: { note: 'Say why you are accepting this risk, for the record.' } });
    const note = input.note ? `${row.verification ? `${row.verification}\n\n` : ''}${iso().slice(0, 10)}, ${actorName(c)}: ${input.note}` : row.verification;
    const res = await commit(c, [
      c.get('db').update(t.findings).set({ status: input.to, verification: note, updatedAt: iso() }).where(and(eq(t.findings.id, row.id), eq(t.findings.status, row.status))),
      audit(c, 'finding.update', `${row.title}: ${FINDING_STATUS[input.to]}`),
    ]);
    c.executionCtx.waitUntil(tellStaff(c.env, c.get('db'), 'A customer has updated something', 'A piece of review work has moved to its next step.', row.requestId ? `/app/staff/requests/${row.requestId}` : '/app/staff'));
    return res;
  })
  .post('/:id/assign', managers, async (c) => {
    const row = await finding(c);
    const { assigneeId } = await body(c, z.object({ assigneeId: z.string().max(40).nullable() }));
    await assignable(c, assigneeId);
    const told = assigneeId ? await notify(c, { userId: assigneeId }, { title: 'You have been given a review finding to fix', link: `/app/help/findings/${row.id}` }) : null;
    return commit(c, [c.get('db').update(t.findings).set({ assigneeId, updatedAt: iso() }).where(eq(t.findings.id, row.id)), audit(c, 'finding.update', row.title), ...(told?.statements ?? [])]);
  });

async function finding(c: Ctx) {
  const [row] = await c.get('db').select().from(t.findings).where(and(eq(t.findings.id, c.req.param('id') ?? ''), eq(t.findings.businessId, c.get('business').id))).limit(1);
  if (!row?.publishedAt || (c.get('role') === 'contributor' && row.assigneeId !== c.get('user').id)) throw notFound('That finding');
  return row;
}
