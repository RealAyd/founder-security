import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { addDays, dayOf } from '../../shared/dates.ts';
import { inviteInput, ROLES, STEP_STATUS } from '../../shared/model.ts';
import { planOffboarding } from '../../shared/offboarding.ts';
import { PLANS } from '../../shared/plans.ts';
import * as t from '../db/schema.ts';
import { fingerprint, newId, newToken } from '../lib/crypto.ts';
import { type App, body, type Ctx, DAY, iso, managers, notFound, owners, Problem, requireRecent } from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import { sendMail, tryMail } from '../lib/mail.ts';
import { actorName, audit, commit, load, mustBelong, run, type Statement } from '../lib/write.ts';
import { find } from './register.ts';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date.');

/* ---------- Access reviews ---------- */

export const reviews = new Hono<App>().use(managers).post('/:id/review', async (c) => {
  const person = await find(c, t.people, c.req.param('id'), 'That person');
  const input = await body(c, z.object({ decisions: z.array(z.object({ accessId: z.string().max(40), decision: z.enum(['keep', 'reduce', 'remove']), note: z.string().trim().max(400).default('') })).min(1, 'Decide on at least one service.').max(200) }));
  await mustBelong(c, { access: input.decisions.map((d) => d.accessId) });
  const db = c.get('db');
  const bid = c.get('business').id;
  const ws = await load(c);
  const now = iso();
  const yesterday = addDays(dayOf(), -1);
  const statements = input.decisions.flatMap((d): Statement[] => {
    const row = ws.access.find((a) => a.id === d.accessId);
    if (!row || row.personId !== person.id || row.status !== 'active') throw notFound('One of those services');
    const asset = ws.assets.find((a) => a.id === row.assetId)!;
    return [
      db.insert(t.decisions).values({ id: newId('dec'), businessId: bid, personId: person.id, assetId: asset.id, decision: d.decision, note: d.note, by: actorName(c), at: now }),
      // Deciding to remove access is not the same as having removed it. Ending it here raises a task that stays open until someone confirms it is done.
      db.update(t.access).set({ reviewedAt: now, ...(d.decision === 'remove' ? { endsOn: yesterday } : {}) }).where(and(eq(t.access.id, row.id), eq(t.access.businessId, bid))),
      ...(d.decision === 'reduce' ? [db.insert(t.tasks).values({
        id: newId('tsk'), businessId: bid, kind: 'manual', title: `Reduce ${person.name}’s access to ${asset.name}`, why: d.note || 'You decided they need less access than they have.',
        steps: ['Change their role in the service’s team settings.', 'Update the level recorded here to match.'], area: 'developer', effort: 'minutes', priority: 74, assetId: asset.id, personId: person.id, link: `/app/people/${person.id}`,
      })] : []),
    ];
  });
  return commit(c, [...statements, db.update(t.people).set({ reviewedAt: now }).where(and(eq(t.people.id, person.id), eq(t.people.businessId, bid))), audit(c, 'access.review', person.name)]);
});

/* ---------- Offboarding ---------- */

const offboarding = async (c: Ctx) => {
  const [row] = await c.get('db').select().from(t.offboardings).where(and(eq(t.offboardings.id, c.req.param('id') ?? ''), eq(t.offboardings.businessId, c.get('business').id))).limit(1);
  if (!row) throw notFound('That checklist');
  return row;
};

/** Confirming a step updates the register, and undoing it puts the record back. */
function effect(c: Ctx, key: string, personId: string, confirmed: boolean): Statement[] {
  const db = c.get('db');
  const bid = c.get('business').id;
  const [what, id] = key.split(':') as [string, string | undefined];
  if (!id) return [];
  if (what === 'remove') return [db.update(t.access).set({ status: confirmed ? 'removed' : 'active', reviewedAt: iso() }).where(and(eq(t.access.id, id), eq(t.access.businessId, bid)))];
  if (what === 'transfer') return [db.update(t.assets).set(confirmed ? { owner: 'business', ownerPersonId: null } : { owner: 'other', ownerPersonId: personId }).where(and(eq(t.assets.id, id), eq(t.assets.businessId, bid)))];
  if (what === 'replace') {
    const now = iso();
    const stages = confirmed ? sql`json_set(${t.credentials.stages}, '$.replaced', ${now}, '$.stored', ${now}, '$.verified', ${now}, '$.revoked', ${now})` : sql`json_remove(${t.credentials.stages}, '$.replaced', '$.verified', '$.revoked')`;
    return [db.update(t.credentials).set({ stages }).where(and(eq(t.credentials.id, id), eq(t.credentials.businessId, bid)))];
  }
  return [];
}

export const offboardingStart = new Hono<App>().use(managers).post('/:id/offboarding', async (c) => {
  if (!PLANS[c.get('business').plan].offboarding) throw new Problem(403, 'plan_limit', 'Offboarding checklists are part of Founder Essentials.');
  const person = await find(c, t.people, c.req.param('id'), 'That person');
  const { endsOn } = await body(c, z.object({ endsOn: day }));
  if (person.status !== 'active') throw new Problem(409, 'already_started', person.status === 'left' ? `${person.name} has already left.` : 'Offboarding has already started.');
  const ws = await load(c);
  const id = newId('off');
  const db = c.get('db');
  const bid = c.get('business').id;
  const steps = planOffboarding(ws.people.find((p) => p.id === person.id)!, ws);
  return commit(c, [
    db.insert(t.offboardings).values({ id, businessId: bid, personId: person.id, endsOn }),
    ...steps.map((s, position) => db.insert(t.offboardingSteps).values({ id: newId('ofs'), businessId: bid, offboardingId: id, position, ...s })),
    db.update(t.people).set({ status: 'leaving', endsOn }).where(and(eq(t.people.id, person.id), eq(t.people.businessId, bid))),
    audit(c, 'offboarding.start', person.name),
  ], { id });
});

export const offboardings = new Hono<App>().use(managers)
  .patch('/:id/steps/:step', async (c) => {
    const row = await offboarding(c);
    if (row.status !== 'open') throw new Problem(409, 'finished', 'This checklist is finished.');
    const input = await body(c, z.object({ status: z.enum(Object.keys(STEP_STATUS) as [keyof typeof STEP_STATUS]), note: z.string().trim().max(400).default('') }));
    const db = c.get('db');
    const [step] = await db.select().from(t.offboardingSteps).where(and(eq(t.offboardingSteps.id, c.req.param('step')), eq(t.offboardingSteps.offboardingId, row.id))).limit(1);
    if (!step) throw notFound('That step');
    if (input.status === 'not_needed' && !input.note) throw new Problem(422, 'invalid', 'Say why this step isn’t needed.', { fields: { note: 'Say why this step isn’t needed.' } });
    const was = step.status === 'confirmed';
    const is = input.status === 'confirmed';
    return commit(c, [
      db.update(t.offboardingSteps).set({ status: input.status, note: input.note, doneBy: input.status === 'todo' ? null : actorName(c), doneAt: input.status === 'todo' ? null : iso() }).where(eq(t.offboardingSteps.id, step.id)),
      ...(was !== is ? effect(c, step.key, row.personId, is) : []),
      audit(c, 'offboarding.step', step.title),
    ]);
  })
  .post('/:id/complete', async (c) => {
    const row = await offboarding(c);
    const person = await find(c, t.people, row.personId, 'That person');
    const db = c.get('db');
    const [left] = await db.select({ n: sql<number>`count(*)` }).from(t.offboardingSteps).where(and(eq(t.offboardingSteps.offboardingId, row.id), sql`${t.offboardingSteps.status} in ('todo', 'awaiting')`));
    if (left?.n) throw new Problem(409, 'steps_left', `${left.n} ${left.n === 1 ? 'step still needs' : 'steps still need'} to be confirmed first.`);
    const ws = await load(c);
    const still = ws.access.filter((a) => a.personId === person.id && a.status === 'active').map((a) => ws.assets.find((x) => x.id === a.assetId)?.name).filter(Boolean);
    if (still.length) throw new Problem(409, 'access_left', `${person.name} is still recorded as having access to ${still.join(', ')}. Remove that first.`);
    const member = ws.members.find((m) => m.personId === person.id);
    if (member) throw new Problem(409, 'member_left', `${person.name} can still sign in to this workspace. Remove them under Settings, Team first.`);
    return commit(c, [
      db.update(t.offboardings).set({ status: 'complete', completedAt: iso() }).where(eq(t.offboardings.id, row.id)),
      db.update(t.people).set({ status: 'left', endsOn: row.endsOn }).where(and(eq(t.people.id, person.id), eq(t.people.businessId, c.get('business').id))),
      audit(c, 'offboarding.complete', person.name),
    ]);
  })
  .delete('/:id', async (c) => {
    const row = await offboarding(c);
    if (row.status !== 'open') throw new Problem(409, 'finished', 'This checklist is finished and is kept as a record.');
    const person = await find(c, t.people, row.personId, 'That person');
    const db = c.get('db');
    return commit(c, [
      db.delete(t.offboardings).where(eq(t.offboardings.id, row.id)),
      db.update(t.people).set({ status: 'active', endsOn: null }).where(and(eq(t.people.id, person.id), eq(t.people.businessId, c.get('business').id))),
      audit(c, 'offboarding.cancel', person.name),
    ]);
  });

/* ---------- Who can sign in to this workspace ---------- */

const INVITE_DAYS = 7;

export const invites = new Hono<App>().use(managers)
  .post('/', async (c) => {
    const input = await body(c, inviteInput);
    if (input.role === 'admin' && c.get('role') !== 'owner') throw new Problem(403, 'not_allowed', 'Only an owner can invite an administrator.');
    await limit(c, 'invite', c.get('business').id, 30, 24 * 60);
    await mustBelong(c, { people: [input.personId] });
    const db = c.get('db');
    const bid = c.get('business').id;
    const [already] = await db.select({ id: t.users.id }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId)).where(and(eq(t.memberships.businessId, bid), eq(t.users.email, input.email))).limit(1);
    if (already) throw new Problem(409, 'already_member', 'That person is already in your team.');
    const token = newToken();
    const values = { role: input.role, personId: input.personId, tokenHash: await fingerprint(c.env, 'invite', token), invitedBy: c.get('user').id, expiresAt: iso(Date.now() + INVITE_DAYS * DAY) };
    const [saved] = await db.insert(t.invites).values({ id: newId('inv'), businessId: bid, email: input.email, ...values }).onConflictDoUpdate({ target: [t.invites.businessId, t.invites.email], set: values }).returning({ id: t.invites.id });
    // The token sits after the # so it is never sent to a server or written to a log when the link is opened.
    await sendMail(c.env, {
      to: input.email, subject: `${actorName(c)} invited you to help with ${c.get('business').name}`,
      lines: [`${actorName(c)} would like your help keeping ${c.get('business').name} secure. You’ll be able to: ${ROLES[input.role].can.charAt(0).toLowerCase()}${ROLES[input.role].can.slice(1)}.`, `The invitation lasts ${INVITE_DAYS} days and only works with this email address.`],
      button: { label: 'Accept the invitation', path: `/app/invite#${token}` },
    });
    return commit(c, [audit(c, 'member.invite', input.email)], { id: saved!.id });
  })
  .delete('/:id', async (c) => {
    const db = c.get('db');
    const bid = c.get('business').id;
    const [row] = await db.select().from(t.invites).where(and(eq(t.invites.id, c.req.param('id')), eq(t.invites.businessId, bid))).limit(1);
    if (!row) throw notFound('That invitation');
    return commit(c, [
      db.update(t.tasks).set({ assigneeId: null }).where(and(eq(t.tasks.businessId, bid), eq(t.tasks.assigneeId, row.id))),
      db.update(t.findings).set({ assigneeId: null }).where(and(eq(t.findings.businessId, bid), eq(t.findings.assigneeId, row.id))),
      db.delete(t.invites).where(eq(t.invites.id, row.id)), audit(c, 'member.uninvite', row.email),
    ]);
  });

export const members = new Hono<App>()
  .patch('/:user', owners, async (c) => {
    requireRecent(c);
    const { role } = await body(c, z.object({ role: z.enum(['owner', 'admin', 'viewer', 'contributor']) }));
    const row = await memberOf(c);
    if (row.role === 'owner' && role !== 'owner') await anotherOwner(c);
    const res = await commit(c, [c.get('db').update(t.memberships).set({ role }).where(and(eq(t.memberships.businessId, c.get('business').id), eq(t.memberships.userId, row.userId))), audit(c, 'member.role', `${row.name || row.email} to ${ROLES[role].label}`)]);
    if (role === 'owner') c.executionCtx.waitUntil(tryMail(c.env, [{ to: row.email, subject: 'You are now an owner', lines: [`${actorName(c)} made you an owner of ${c.get('business').name}. Owners can manage billing, support access and closing the account.`], button: { label: 'Open the workspace', path: '/app' } }]));
    return res;
  })
  .delete('/:user', async (c) => {
    const row = await memberOf(c);
    const leaving = row.userId === c.get('user').id;
    if (!leaving) {
      if (c.get('role') !== 'owner' && !(c.get('role') === 'admin' && row.role !== 'owner' && row.role !== 'admin')) throw new Problem(403, 'not_allowed', 'Only an owner can remove this person.');
      requireRecent(c);
    }
    if (row.role === 'owner') await anotherOwner(c);
    const db = c.get('db');
    const bid = c.get('business').id;
    const statements: Statement[] = [
      db.delete(t.memberships).where(and(eq(t.memberships.businessId, bid), eq(t.memberships.userId, row.userId))),
      db.update(t.tasks).set({ assigneeId: null }).where(and(eq(t.tasks.businessId, bid), eq(t.tasks.assigneeId, row.userId))),
      db.update(t.findings).set({ assigneeId: null }).where(and(eq(t.findings.businessId, bid), eq(t.findings.assigneeId, row.userId))),
      db.delete(t.notifications).where(and(eq(t.notifications.businessId, bid), eq(t.notifications.userId, row.userId))),
      audit(c, leaving ? 'member.leave' : 'member.remove', row.name || row.email),
    ];
    if (leaving) { await run(c, statements); return c.json({ ok: true, left: true }); }
    return commit(c, statements);
  });

async function memberOf(c: Ctx) {
  const [row] = await c.get('db').select({ userId: t.users.id, name: t.users.name, email: t.users.email, role: t.memberships.role }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId))
    .where(and(eq(t.memberships.businessId, c.get('business').id), eq(t.memberships.userId, c.req.param('user') ?? ''))).limit(1);
  if (!row) throw notFound('That person');
  return row;
}
async function anotherOwner(c: Ctx) {
  const [row] = await c.get('db').select({ n: sql<number>`count(*)` }).from(t.memberships).where(and(eq(t.memberships.businessId, c.get('business').id), eq(t.memberships.role, 'owner')));
  if ((row?.n ?? 0) < 2) throw new Problem(409, 'only_owner', 'A business always needs an owner. Make someone else an owner first.');
}
