import { and, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { dayOf } from '../../shared/dates.ts';
import { proofInput, taskInput, type Task } from '../../shared/model.ts';
import { deriveTasks, type Resolve } from '../../shared/tasks.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, iso, managers, notFound, Problem } from '../lib/http.ts';
import { actorName, audit, commit, load, mustBelong, notify, type Statement, tell } from '../lib/write.ts';
import { find } from './register.ts';

const mine = (c: Ctx, id: string) => and(eq(t.tasks.id, id), eq(t.tasks.businessId, c.get('business').id));

/** A contributor can only touch what was given to them. Anything else might as well not exist. */
async function task(c: Ctx): Promise<Task> {
  const [row] = await c.get('db').select().from(t.tasks).where(mine(c, c.req.param('id') ?? '')).limit(1);
  if (!row || (c.get('role') === 'contributor' && row.assigneeId !== c.get('user').id)) throw notFound('That task');
  if (c.get('role') === 'viewer') throw new Problem(403, 'not_allowed', 'Your role can see tasks but not change them.');
  return row;
}

/** Something we saw on a website. The website's own page is where it's checked again, or left as it is. */
const isProblem = (row: Task) => row.ruleKey?.startsWith('problem:') ?? false;

/** Completing a task updates the record behind it. The change is worked out here, never taken from the browser. */
function apply(c: Ctx, resolve: Resolve): Statement {
  const db = c.get('db');
  const bid = c.get('business').id;
  const today = dayOf();
  switch (resolve.set) {
    case 'asset': return db.update(t.assets).set(resolve.patch).where(and(eq(t.assets.id, resolve.id), eq(t.assets.businessId, bid)));
    case 'access': return db.update(t.access).set({ status: 'removed', reviewedAt: iso() }).where(and(eq(t.access.id, resolve.id), eq(t.access.businessId, bid)));
    case 'person_review': return db.update(t.people).set({ reviewedAt: iso() }).where(and(eq(t.people.id, resolve.id), eq(t.people.businessId, bid)));
    case 'backup': return db.update(t.backups).set({ [resolve.field]: today }).where(and(eq(t.backups.id, resolve.id), eq(t.backups.businessId, bid)));
    case 'fact': {
      const values = { answer: resolve.answer, note: '', confirmedAt: iso() };
      return db.insert(t.facts).values({ businessId: bid, questionId: resolve.id, ...values }).onConflictDoUpdate({ target: [t.facts.businessId, t.facts.questionId], set: values });
    }
  }
}

export const taskRoutes = new Hono<App>()
  .post('/', managers, async (c) => {
    const input = await body(c, taskInput);
    await assignable(c, input.assigneeId);
    const id = newId('tsk');
    const told = input.assigneeId ? await giveTask(c, input.assigneeId) : null;
    const res = await commit(c, [
      c.get('db').insert(t.tasks).values({ id, businessId: c.get('business').id, kind: 'manual', title: input.title, why: input.detail, area: input.area, dueOn: input.dueOn, assigneeId: input.assigneeId, priority: 60 }),
      audit(c, 'task.create', input.title), ...(told?.statements ?? []),
    ], { id });
    told?.send();
    return res;
  })
  .put('/:id', managers, async (c) => {
    const row = await task(c);
    if (row.kind !== 'manual') throw new Problem(409, 'from_register', 'This task comes from your register, so change the record it is about.');
    const input = await body(c, taskInput);
    await assignable(c, input.assigneeId);
    return commit(c, [c.get('db').update(t.tasks).set({ title: input.title, why: input.detail, area: input.area, dueOn: input.dueOn, assigneeId: input.assigneeId }).where(mine(c, row.id)), audit(c, 'task.update', input.title)]);
  })
  .delete('/:id', managers, async (c) => {
    const row = await task(c);
    if (row.kind === 'rule') throw new Problem(409, 'from_register', 'This task comes from your register. Mark it as not needed instead.');
    return commit(c, [c.get('db').delete(t.tasks).where(mine(c, row.id)), audit(c, 'task.delete', row.title)]);
  })

  .post('/:id/done', async (c) => {
    const row = await task(c);
    if (row.status === 'done') throw new Problem(409, 'already_done', 'This task is already done.');
    const proof = await body(c, proofInput);
    const evidence = proof.note || proof.url ? proof : null;
    const db = c.get('db');
    const bid = c.get('business').id;
    const by = actorName(c);
    const record: Statement[] = evidence ? [db.insert(t.evidence).values({ id: newId('evd'), businessId: bid, assetId: row.assetId, taskId: row.id, note: evidence.note, url: evidence.url, by })] : [];
    const close = db.update(t.tasks).set({ status: 'done', closedAt: iso(), closedBy: by, closedNote: evidence?.note ?? '' }).where(mine(c, row.id));

    // Someone who was asked to confirm an account is theirs is the person whose word we want, whatever their role.
    if (row.kind === 'confirm_owner' && row.assetId) {
      if (row.assigneeId !== c.get('user').id) throw new Problem(403, 'not_allowed', 'Only the person who was asked can confirm this.');
      const told = await notify(c, { managers: true }, { title: `${by} confirmed an account`, body: row.title, link: `/app/accounts/${row.assetId}` });
      return commit(c, [
        close, db.update(t.assets).set({ verification: 'confirmed' }).where(and(eq(t.assets.id, row.assetId), eq(t.assets.businessId, bid))),
        ...(record.length ? record : [db.insert(t.evidence).values({ id: newId('evd'), businessId: bid, assetId: row.assetId, taskId: row.id, note: `${by} confirmed that the details are right.`, by })]),
        audit(c, 'asset.confirm', row.title), ...told.statements,
      ]);
    }

    // A contributor can say something is done. Only a manager can record it as done.
    if (c.get('role') === 'contributor') {
      const told = await notify(c, { managers: true }, { title: `${by} says a task is done`, body: row.title, link: `/app/plan?task=${row.id}` });
      return commit(c, [
        db.update(t.tasks).set({ status: 'waiting', closedNote: evidence?.note ?? '', closedBy: by }).where(mine(c, row.id)), ...record,
        audit(c, 'task.submit', row.title), ...told.statements,
      ]);
    }

    if (row.kind !== 'rule' || !row.ruleKey) return commit(c, [close, ...record, audit(c, 'task.done', row.title)]);

    const ws = await load(c);
    const rule = deriveTasks(ws, dayOf()).find((d) => d.key === row.ruleKey);
    if (rule && !rule.resolve) throw new Problem(409, 'finish_elsewhere', isProblem(row) ? 'We tick this off ourselves, once we can see it’s been put right. Open the website and check again.' : 'This one is finished by updating the record it is about.', { link: rule.link });
    const backed: Statement[] = record.length && row.assetId ? [db.update(t.assets).set({ verification: 'evidenced' }).where(and(eq(t.assets.id, row.assetId), eq(t.assets.businessId, bid), eq(t.assets.verification, 'stated')))] : [];
    return commit(c, [...(rule?.resolve ? [apply(c, rule.resolve)] : []), ...record, ...backed, audit(c, 'task.done', row.title)], { notes: { [row.id]: evidence?.note ?? row.closedNote } });
  })

  .post('/:id/dismiss', managers, async (c) => {
    const row = await task(c);
    if (row.status === 'done') throw new Problem(409, 'already_done', 'This task is already done.');
    if (isProblem(row)) throw new Problem(409, 'finish_elsewhere', 'Open the website to say why you’re leaving this as it is.', { link: row.link });
    const { note } = await body(c, z.object({ note: z.string().trim().min(3, 'Say why it isn’t needed, so you remember later.').max(400) }));
    return commit(c, [c.get('db').update(t.tasks).set({ status: 'dismissed', closedAt: iso(), closedBy: actorName(c), closedNote: note }).where(mine(c, row.id)), audit(c, 'task.dismiss', row.title)]);
  })
  .post('/:id/reopen', managers, async (c) => {
    const row = await task(c);
    if (row.status === 'done' && row.kind === 'rule') throw new Problem(409, 'from_register', 'Change the record this was about, and the task will come back by itself.');
    const told = row.status === 'waiting' && row.assigneeId ? await notify(c, { userId: row.assigneeId }, { title: 'A task was sent back to you', body: row.title, link: `/app/plan?task=${row.id}` }) : null;
    return commit(c, [c.get('db').update(t.tasks).set({ status: 'open', closedAt: null, closedBy: null, closedNote: '' }).where(mine(c, row.id)), audit(c, 'task.reopen', row.title), ...(told?.statements ?? [])]);
  })
  .post('/:id/assign', managers, async (c) => {
    const row = await task(c);
    if (row.kind === 'confirm_owner') throw new Problem(409, 'fixed_person', 'This was sent to one person to confirm. Remove it and ask someone else instead.');
    const { assigneeId } = await body(c, z.object({ assigneeId: z.string().max(40).nullable() }));
    await assignable(c, assigneeId);
    const told = assigneeId ? await giveTask(c, assigneeId) : null;
    const res = await commit(c, [c.get('db').update(t.tasks).set({ assigneeId }).where(mine(c, row.id)), audit(c, 'task.assign', row.title), ...(told?.statements ?? [])]);
    told?.send();
    return res;
  });

/** Work can be given to a member, or to someone who has been invited and has not joined yet. */
export async function assignable(c: Ctx, id: string | null) {
  if (!id) return;
  const db = c.get('db');
  const bid = c.get('business').id;
  const [members, invites] = await db.batch([
    db.select({ id: t.memberships.userId }).from(t.memberships).where(and(eq(t.memberships.businessId, bid), eq(t.memberships.userId, id), inArray(t.memberships.role, ['owner', 'admin', 'contributor']))),
    db.select({ id: t.invites.id }).from(t.invites).where(and(eq(t.invites.businessId, bid), eq(t.invites.id, id))),
  ]);
  if (!members.length && !invites.length) throw new Problem(422, 'unknown_reference', 'Choose someone who can work on tasks.');
}

const giveTask = (c: Ctx, assigneeId: string) => tell(c, assigneeId, { title: 'You have a new task', body: `${actorName(c)} gave you something to do.`, link: '/app/plan' }, {
  subject: 'You have a new task', lines: ['Someone in your team has given you something to do.', 'We leave the details out of emails. Sign in to see what it is and how to do it.'], button: { label: 'See your tasks', path: '/app/plan' },
});

/** Asks someone to confirm, in their own words, that an account's details are right. */
export const askOwner = new Hono<App>().use(managers).post('/', async (c) => {
  const asset = await find(c, t.assets, c.req.param('id') ?? '', 'That account');
  const { assigneeId } = await body(c, z.object({ assigneeId: z.string().max(40) }));
  await assignable(c, assigneeId);
  await mustBelong(c, { assets: [asset.id] });
  const db = c.get('db');
  const bid = c.get('business').id;
  const [open] = await db.select({ id: t.tasks.id }).from(t.tasks).where(and(eq(t.tasks.businessId, bid), eq(t.tasks.assetId, asset.id), eq(t.tasks.kind, 'confirm_owner'), sql`${t.tasks.status} in ('open', 'waiting')`)).limit(1);
  if (open) throw new Problem(409, 'already_asked', 'Someone has already been asked about this account.');
  const told = await giveTask(c, assigneeId);
  const res = await commit(c, [
    db.insert(t.tasks).values({
      id: newId('tsk'), businessId: bid, kind: 'confirm_owner', title: `Confirm who controls ${asset.name}`,
      why: `${c.get('business').name} would like you to confirm that this account is held the way it has been recorded.`,
      steps: ['Sign in to the account and open its settings.', 'Check whose name and email address it is registered to.', 'Confirm below, and add a note saying who holds it. Never include a password.'],
      area: 'ownership', effort: 'minutes', priority: 78, assetId: asset.id, assigneeId, link: `/app/accounts/${asset.id}`,
    }),
    audit(c, 'asset.ask', asset.name), ...told.statements,
  ]);
  told.send();
  return res;
});
