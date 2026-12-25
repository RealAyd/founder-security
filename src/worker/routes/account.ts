import { and, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { deleteCookie } from 'hono/cookie';
import { z } from 'zod';
import { type Answers, cleanAnswers } from '../../shared/assessment/engine.ts';
import { question, type QuestionId } from '../../shared/assessment/questions.ts';
import { formatDay, pounds } from '../../shared/dates.ts';
import { businessInput, factInput, personName, ROLES } from '../../shared/model.ts';
import { BUSINESSES_EACH } from '../../shared/plans.ts';
import * as t from '../db/schema.ts';
import { features } from '../env.ts';
import { fingerprint, newId } from '../lib/crypto.ts';
import { type App, body, callerIp, cookieName, cookieOptions, iso, managers, notFound, owners, Problem, requireRecent, signedIn } from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import { tryMail } from '../lib/mail.ts';
import { audit, auditMe, actorName, commit, entry, load, openWorkspace, recordPage, run, type Statement, view } from '../lib/write.ts';
import { orderName, tellStaff } from './billing.ts';
import { leaksToSortOut } from './personal.ts';
import { cancelInvites, onlyOwner, ownerBesides } from './team.ts';

/** Only answers to questions we ask are kept, before anything else looks at them. */
const answersInput = z.record(z.string(), z.unknown()).default({}).transform(cleanAnswers);

/** Answers from a free check become the first facts about a business. */
const factStatements = (db: App['Variables']['db'], businessId: string, answers: Answers): Statement[] =>
  Object.entries(answers).map(([questionId, answer]) => db.insert(t.facts).values({ businessId, questionId, answer: answer!, confirmedAt: iso() })
    .onConflictDoUpdate({ target: [t.facts.businessId, t.facts.questionId], set: { answer: answer!, confirmedAt: iso() } }));

export const account = new Hono<App>()
  .use(signedIn)

  .get('/', async (c) => {
    const db = c.get('db');
    const user = c.get('user');
    const [mine, keys, staffRows] = await db.batch([
      db.select({ id: t.businesses.id, name: t.businesses.name, plan: t.businesses.plan, role: t.memberships.role, emailReminders: t.memberships.emailReminders }).from(t.memberships)
        .innerJoin(t.businesses, eq(t.businesses.id, t.memberships.businessId)).where(eq(t.memberships.userId, user.id)).orderBy(t.memberships.createdAt),
      db.select({ n: sql<number>`count(*)` }).from(t.passkeys).where(eq(t.passkeys.userId, user.id)),
      db.select({ role: t.staff.role }).from(t.staff).where(eq(t.staff.userId, user.id)),
    ]);
    return c.json({
      user: { id: user.id, email: user.email, name: user.name, passkeyOnly: user.passkeyOnly, passkeys: keys[0]?.n ?? 0 },
      businesses: mine, staffRole: staffRows[0]?.role ?? null, features: features(c.env), leaks: await leaksToSortOut(db, user.id),
    });
  })
  .patch('/', async (c) => {
    const { name } = await body(c, z.object({ name: personName }));
    if (name === c.get('user').name) return c.json({ ok: true });
    // Everybody in the same businesses has to read past these in the record.
    await limit(c, 'rename', c.get('user').id, 10, 60);
    await run(c, [c.get('db').update(t.users).set({ name }).where(eq(t.users.id, c.get('user').id)), ...await auditMe(c, 'me.name', name)]);
    return c.json({ ok: true });
  })
  .delete('/', async (c) => {
    requireRecent(c);
    const { email } = await body(c, z.object({ email: z.string().trim().toLowerCase().max(254) }));
    const db = c.get('db');
    const me = c.get('user');
    if (email !== me.email) throw new Problem(422, 'invalid', 'Type your own email address to confirm.', { fields: { email: 'Type your own email address to confirm.' } });
    const [mine, staff] = await db.batch([
      db.select({ id: t.businesses.id, name: t.businesses.name, alone: sql<boolean>`not ${ownerBesides(t.businesses.id, me.id)}`.mapWith(Boolean) }).from(t.memberships)
        .innerJoin(t.businesses, eq(t.businesses.id, t.memberships.businessId)).where(eq(t.memberships.userId, me.id)),
      db.select({ id: t.staff.userId }).from(t.staff).where(eq(t.staff.userId, me.id)),
    ]);
    const alone = mine.filter((b) => b.alone).map((b) => b.name);
    if (alone.length) throw new Problem(409, 'only_owner', `You are the only owner of ${alone.join(' and ')}. Make someone else an owner, or delete it first.`);
    await run(c, [
      ...mine.map((b) => audit(c, 'member.leave', '', { businessId: b.id, onlyIf: ownerBesides(b.id, me.id) })),
      ...staff.map(() => audit(c, 'staff.remove', actorName(c), { businessId: null, staff: true })),
      ...await cancelInvites(c, eq(t.invites.invitedBy, me.id)),
      db.update(t.tasks).set({ assigneeId: null }).where(eq(t.tasks.assigneeId, me.id)), db.update(t.findings).set({ assigneeId: null }).where(eq(t.findings.assigneeId, me.id)),
      db.delete(t.users).where(eq(t.users.id, me.id)),
    ], onlyOwner());
    deleteCookie(c, cookieName(c.env, 'session'), cookieOptions(c.env, 0));
    return c.json({ ok: true });
  });

export const newBusiness = new Hono<App>().use(signedIn).post('/', async (c) => {
  const input = await body(c, businessInput.extend({ yourName: personName, answers: answersInput, emailReminders: z.boolean().default(false) }));
  const db = c.get('db');
  const user = c.get('user');
  await limit(c, 'new-business', user.id, 10, 24 * 60);
  const id = newId('biz');
  const personId = newId('per');
  const renamed = user.name && user.name !== input.yourName ? await auditMe(c, 'me.name', input.yourName) : [];
  // So the first line of their record has the name they just gave, not an email address.
  c.set('user', { ...user, name: input.yourName });
  await run(c, [
    ...renamed,
    db.insert(t.businesses).values({ id, name: input.name, context: input.context }),
    db.update(t.users).set({ name: input.yourName }).where(eq(t.users.id, user.id)),
    db.insert(t.people).values({ id: personId, businessId: id, name: input.yourName, kind: 'founder', email: user.email }),
    db.insert(t.memberships).values({ businessId: id, userId: user.id, role: 'owner', personId, emailReminders: input.emailReminders }),
    ...factStatements(db, id, input.answers),
    audit(c, 'business.create', input.name, { businessId: id, onlyIf: sql`(select count(*) from memberships where user_id = ${user.id} and role = 'owner') <= ${BUSINESSES_EACH}` }),
  ], new Problem(403, 'full', `You can own up to ${BUSINESSES_EACH} businesses here. Contact us if you need more.`));
  return c.json({ id }, 201);
});

/* ---------- One business ---------- */

export const business = new Hono<App>()
  .get('/workspace', async (c) => c.json(view(c, await openWorkspace(c))))

  .patch('/', managers, async (c) => {
    const input = await body(c, businessInput);
    return commit(c, [c.get('db').update(t.businesses).set(input).where(eq(t.businesses.id, c.get('business').id)), audit(c, 'business.update')]);
  })
  .delete('/', owners, async (c) => {
    requireRecent(c);
    const { name } = await body(c, z.object({ name: z.string().trim().max(80) }));
    if (name !== c.get('business').name) throw new Problem(422, 'invalid', 'Type the business name exactly as it is shown.', { fields: { name: 'Type the business name exactly as it is shown.' } });
    const db = c.get('db');
    const bid = c.get('business').id;
    const unpaid = and(eq(t.orders.status, 'pending'), eq(t.orders.method, 'invoice'));
    const [orders, underWay] = await db.batch([
      db.select().from(t.orders).where(and(eq(t.orders.businessId, bid), or(inArray(t.orders.status, ['paid', 'refunded']), unpaid))),
      db.select({ id: t.requests.id }).from(t.requests).where(and(eq(t.requests.businessId, bid), eq(t.requests.status, 'active'))).limit(1),
    ]);
    await run(c, [
      // Tax law makes us keep what was sold and when. Our own record keeps that much, and doesn't say who bought it.
      ...orders.map((o) => entry(db, null, { actorId: null, actor: 'A customer', staff: false }, 'order.keep',
        `${orderName(o)}, ${pounds(o.pence)}, ${o.paidAt ? `paid by ${o.method} on ${formatDay(o.paidAt)}` : `invoice asked for on ${formatDay(o.createdAt)} and not paid`}${o.status === 'refunded' ? ', refunded' : ''} (${o.id})`)),
      // Every table that belongs to a business is deleted with it.
      db.delete(t.businesses).where(eq(t.businesses.id, bid)),
    ]);
    if (underWay.length || orders.some((o) => o.status === 'pending')) {
      await tellStaff(c, [], 'A customer has deleted their business', 'We were working on something for them, or waiting for them to pay an invoice. The record says what they had ordered.', '/app/staff/record');
    }
    return c.json({ ok: true });
  })

  .get('/export', managers, async (c) => {
    requireRecent(c);
    const db = c.get('db');
    const bid = c.get('business').id;
    const workspace = await load(c);
    const [log, orders, grants] = await db.batch([
      db.select().from(t.auditLog).where(eq(t.auditLog.businessId, bid)).orderBy(t.auditLog.at),
      db.select({ item: t.orders.item, pence: t.orders.pence, method: t.orders.method, status: t.orders.status, createdAt: t.orders.createdAt, paidAt: t.orders.paidAt }).from(t.orders).where(eq(t.orders.businessId, bid)),
      db.select().from(t.supportGrants).where(eq(t.supportGrants.businessId, bid)),
    ]);
    await run(c, [audit(c, 'business.export')]);
    return c.json({ exportedAt: iso(), about: 'Everything stored about this business. It contains no passwords, keys or recovery codes, because we never hold any.', workspace, record: log, orders, supportAccess: grants });
  })

  .put('/facts/:question', managers, async (c) => {
    const id = c.req.param('question');
    const answers = cleanAnswers({ [id]: 'yes' });
    if (!(id in answers)) throw notFound('That question');
    const input = await body(c, factInput);
    const values = { ...input, confirmedAt: iso() };
    return commit(c, [
      c.get('db').insert(t.facts).values({ businessId: c.get('business').id, questionId: id, ...values }).onConflictDoUpdate({ target: [t.facts.businessId, t.facts.questionId], set: values }),
      audit(c, 'fact.update', question(id as QuestionId).ask),
    ]);
  })
  .post('/facts/import', managers, async (c) => {
    const { answers } = await body(c, z.object({ answers: answersInput }));
    return commit(c, [...factStatements(c.get('db'), c.get('business').id, answers), audit(c, 'fact.import')]);
  })

  .patch('/preferences', async (c) => {
    const { emailReminders } = await body(c, z.object({ emailReminders: z.boolean() }));
    await c.get('db').update(t.memberships).set({ emailReminders }).where(and(eq(t.memberships.businessId, c.get('business').id), eq(t.memberships.userId, c.get('user').id)));
    return c.json({ ok: true });
  })
  .patch('/assistant-settings', managers, async (c) => {
    const { services } = await body(c, z.object({ services: z.boolean() }));
    return commit(c, [c.get('db').update(t.businesses).set({ assistantServices: services }).where(eq(t.businesses.id, c.get('business').id)), audit(c, 'assistant.settings', services ? 'service names shown' : 'service names hidden')]);
  })

  .get('/record', managers, async (c) => c.json(await recordPage(c, eq(t.auditLog.businessId, c.get('business').id))))

  .get('/notifications', async (c) => {
    const rows = await c.get('db').select({ id: t.notifications.id, title: t.notifications.title, body: t.notifications.body, link: t.notifications.link, createdAt: t.notifications.createdAt, readAt: t.notifications.readAt })
      .from(t.notifications).where(and(eq(t.notifications.userId, c.get('user').id), eq(t.notifications.businessId, c.get('business').id))).orderBy(sql`${t.notifications.createdAt} desc`).limit(100);
    return c.json({ notifications: rows });
  })
  .post('/notifications/read', async (c) => {
    await c.get('db').update(t.notifications).set({ readAt: iso() }).where(and(eq(t.notifications.userId, c.get('user').id), eq(t.notifications.businessId, c.get('business').id), sql`${t.notifications.readAt} is null`));
    return c.json({ ok: true });
  })

  /* Letting our support team look, for a set time. */
  .get('/support-access', managers, async (c) => {
    const rows = await c.get('db').select().from(t.supportGrants).where(eq(t.supportGrants.businessId, c.get('business').id)).orderBy(sql`${t.supportGrants.createdAt} desc`).limit(20);
    return c.json({ grants: rows.map((g) => ({ ...g, active: !g.revokedAt && g.expiresAt > iso() })) });
  })
  .post('/support-access', owners, async (c) => {
    requireRecent(c);
    const input = await body(c, z.object({ days: z.union([z.literal(1), z.literal(3), z.literal(7)]), reason: z.string().trim().max(300).default('') }));
    const db = c.get('db');
    const expiresAt = iso(Date.now() + input.days * 86_400_000);
    await run(c, [
      db.update(t.supportGrants).set({ revokedAt: iso() }).where(and(eq(t.supportGrants.businessId, c.get('business').id), sql`${t.supportGrants.revokedAt} is null`)),
      db.insert(t.supportGrants).values({ id: newId('grt'), businessId: c.get('business').id, grantedBy: c.get('user').id, reason: input.reason, expiresAt }),
      audit(c, 'support.grant', expiresAt.slice(0, 10)),
    ]);
    return c.json({ ok: true });
  })
  .delete('/support-access', managers, async (c) => {
    await run(c, [
      c.get('db').update(t.supportGrants).set({ revokedAt: iso() }).where(and(eq(t.supportGrants.businessId, c.get('business').id), sql`${t.supportGrants.revokedAt} is null`)),
      audit(c, 'support.revoke'),
    ]);
    return c.json({ ok: true });
  });

/* ---------- Invitations, opened from an email link ---------- */

const invitation = async (c: Parameters<typeof signedIn>[0], token: string) => {
  const [row] = await c.get('db').select({ invite: t.invites, business: t.businesses.name }).from(t.invites).innerJoin(t.businesses, eq(t.businesses.id, t.invites.businessId))
    .where(and(eq(t.invites.tokenHash, await fingerprint(c.env, 'invite', token)), gt(t.invites.expiresAt, iso()))).limit(1);
  if (!row) throw inviteGone();
  return row;
};
const inviteGone = () => new Problem(404, 'invite_gone', 'This invitation has expired, been cancelled or already been used. Ask for a new one.');
const tokenInput = z.object({ token: z.string().max(100) });
const hide = (email: string) => email.replace(/^(.).*(@.*)$/, '$1•••$2');

export const invitations = new Hono<App>()
  .post('/look', async (c) => {
    await limit(c, 'invite-ip', callerIp(c), 60, 60);
    const { token } = await body(c, tokenInput, { mayContainCodes: true });
    const { invite, business: name } = await invitation(c, token);
    return c.json({ business: name, role: invite.role, sentTo: hide(invite.email) });
  })
  .post('/accept', signedIn, async (c) => {
    const { token } = await body(c, tokenInput, { mayContainCodes: true });
    const { invite, business: name } = await invitation(c, token);
    const user = c.get('user');
    if (user.email !== invite.email) throw new Problem(403, 'other_email', `This invitation was sent to ${hide(invite.email)}. Sign in with that address to accept it.`);
    const db = c.get('db');
    const { id, businessId, role, tokenHash } = invite;
    // Using up the invitation and joining happen together, so it can't be used twice, or after somebody has cancelled it.
    await run(c, [
      audit(c, 'member.join', ROLES[role].label.toLowerCase(), {
        businessId, onlyIf: sql`exists (select 1 from invites where id = ${id} and token_hash = ${tokenHash}) and not exists (select 1 from memberships where business_id = ${businessId} and user_id = ${user.id})`,
      }),
      db.insert(t.memberships).values({ businessId, userId: user.id, role, personId: invite.personId }),
      db.update(t.tasks).set({ assigneeId: user.id }).where(and(eq(t.tasks.businessId, businessId), eq(t.tasks.assigneeId, id))),
      db.update(t.findings).set({ assigneeId: user.id }).where(and(eq(t.findings.businessId, businessId), eq(t.findings.assigneeId, id))),
      db.delete(t.invites).where(eq(t.invites.id, id)),
    ], inviteGone());
    if (role === 'admin') {
      const owners = await db.select({ email: t.users.email }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId)).where(and(eq(t.memberships.businessId, businessId), eq(t.memberships.role, 'owner')));
      c.executionCtx.waitUntil(tryMail(c.env, owners.map((o) => ({
        to: o.email, subject: 'Someone has joined your team', lines: ['Someone has accepted an invitation to help run one of your businesses.', 'If you weren’t expecting this, sign in and check who’s in your team.'], button: { label: 'Check your team', path: '/app/settings/team' },
      }))));
    }
    return c.json({ businessId, business: name });
  });
