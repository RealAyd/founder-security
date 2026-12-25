import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { dayOf, formatDay } from '../../shared/dates.ts';
import type { AuditAction, Workspace } from '../../shared/model.ts';
import { PLANS, ROOM_FOR } from '../../shared/plans.ts';
import * as t from '../db/schema.ts';
import { newId } from './crypto.ts';
import { type Ctx, type Db, iso, MINUTE, Problem, turnedDown } from './http.ts';
import { within } from './limits.ts';
import { type Mail, tryMail } from './mail.ts';
import { claimDay, forContributor, loadWorkspace, refreshForToday, syncTasks } from './workspace.ts';

export type Statement = BatchItem<'sqlite'>;

export const actorName = (c: Ctx) => c.get('user').name || c.get('user').email;
/** Adds a note under the ones already there, saying who wrote it and when. */
export const addNote = (c: Ctx, notes: string, note: string) => (note ? [notes, `${formatDay(dayOf())}, ${actorName(c)}: ${note}`].filter(Boolean).join('\n\n') : notes);

/** Who did something: one of us, a customer, or a company such as Stripe, which has no account here. */
export type By = { actorId: string | null; actor: string; staff: boolean };

/**
 * A line in the record. With `onlyIf`, the database refuses to write the line unless that is true at the very
 * moment of saving. Everything sent with it is then undone, so two people acting at once can't both succeed.
 */
export const entry = (db: Db, businessId: string | null, by: By, action: AuditAction, subject: string, onlyIf?: SQL): Statement =>
  db.insert(t.auditLog).values({ id: newId('log'), businessId, ...by, action, subject: onlyIf ? sql`case when ${onlyIf} then ${subject.slice(0, 200)} end` : subject.slice(0, 200) });

export const audit = (c: Ctx, action: AuditAction, subject = '', options: { businessId?: string | null; staff?: boolean; onlyIf?: SQL } = {}): Statement =>
  entry(c.get('db'), options.businessId === undefined ? (c.get('business')?.id ?? null) : options.businessId, { actorId: c.get('user').id, actor: actorName(c), staff: options.staff ?? false }, action, subject, options.onlyIf);

/** For something people do over and over, such as each part of one check. It's one line in the record, not seven. */
export const auditOnce = (c: Ctx, action: AuditAction, subject: string, minutes: number): Statement => {
  const [bid, me, line] = [c.get('business').id, c.get('user').id, subject.slice(0, 200)];
  const a = t.auditLog;
  return c.get('db').insert(a).select(sql`select ${newId('log')}, ${bid}, ${me}, ${actorName(c)}, 0, ${action}, ${line}, ${iso()} where not exists
    (select 1 from ${a} where ${a.businessId} = ${bid} and ${a.at} > ${iso(Date.now() - minutes * MINUTE)} and ${a.actorId} = ${me} and ${a.action} = ${action} and ${a.subject} = ${line})`);
};

/** For `onlyIf`: the row is still there, and still at the step it was at when somebody decided what to do with it. */
export const still = (table: typeof t.requests | typeof t.findings | typeof t.orders | typeof t.enquiries | typeof t.incidents | typeof t.approvals, id: string, status?: string) =>
  sql`exists (select 1 from ${table} where ${table.id} = ${id}${status === undefined ? sql`` : sql` and ${table.status} = ${status}`})`;
export const changedSince = () => new Problem(409, 'changed', 'This changed while you had it open. Reload the page, then try again.');

const ROOM = { assets: 'accounts', people: 'people', projects: 'projects', credentials: 'credentials', backups: 'backups', emergency_contacts: 'emergency contacts', service_requests: 'requests', approvals: 'requests for approval', websites: 'websites' };
/**
 * Whether one more fits, counted as it is saved, so that several sent at the same moment can't slip past.
 * The entry that carries `onlyIf` goes after whatever is being added.
 */
export function room(c: Ctx, table: keyof typeof ROOM): { onlyIf: SQL; refusal: Problem } {
  const { id, plan } = c.get('business');
  const byPlan = table === 'assets' || table === 'people' || table === 'websites';
  const most = byPlan ? PLANS[plan][table] : ROOM_FOR;
  // Somebody who has left stays on the list as history, and doesn't count.
  const counted = table === 'people' ? sql`status <> 'left'` : sql`true`;
  return {
    onlyIf: sql`(select count(*) from ${sql.raw(table)} where business_id = ${id} and ${counted}) <= ${most}`,
    refusal: byPlan && plan === 'free'
      ? new Problem(403, 'plan_limit', table === 'websites' ? `The free plan covers one website. Founder Essentials covers ${PLANS.essentials.websites}.` : `The free plan covers ${most} ${ROOM[table]}. Founder Essentials covers as many as you’re likely to need.`)
      : new Problem(403, 'full', `You’ve reached the limit of ${most} ${ROOM[table]}. Contact us if you need more.`),
  };
}

/** Something a person changed about themselves. Every business they can reach has it in its record, and so do we if they work here. */
export async function auditMe(c: Ctx, action: AuditAction, subject = ''): Promise<Statement[]> {
  const db = c.get('db');
  const me = c.get('user').id;
  const [mine, staff] = await db.batch([
    db.select({ id: t.memberships.businessId }).from(t.memberships).where(eq(t.memberships.userId, me)),
    db.select({ id: t.staff.userId }).from(t.staff).where(eq(t.staff.userId, me)),
  ]);
  return [...mine.map((b) => audit(c, action, subject, { businessId: b.id })), ...staff.map(() => audit(c, action, subject, { businessId: null, staff: true }))];
}

/** Saves all of it or none of it. `refusal` is the answer when an entry's `onlyIf` turned out not to be true. */
export async function run(c: Ctx, statements: Statement[], refusal?: Problem) {
  if (!statements.length) return [];
  try {
    return await c.get('db').batch(statements as [Statement, ...Statement[]]);
  } catch (error) {
    if (refusal && refused(error)) throw refusal;
    throw error;
  }
}
export const refused = (error: unknown) => turnedDown(error, 'NOT NULL constraint failed: audit_log.subject');

export const load = (c: Ctx) => loadWorkspace(c.get('db'), c.get('business'), { userId: c.get('user').id, role: c.get('role') });

export const view = (c: Ctx, ws: Workspace) => (c.get('role') === 'contributor' ? forContributor(ws) : ws);

/**
 * How every change to a business happens: the change and its audit entry are
 * saved together or not at all, the action plan is brought up to date, and the
 * whole workspace goes back so the screen never shows something stale.
 */
export async function commit(c: Ctx, statements: Statement[], options: { id?: string; notes?: Record<string, string>; refusal?: Problem } = {}) {
  await run(c, statements, options.refusal);
  const ws = await load(c);
  await syncTasks(c.get('db'), ws, actorName(c), options.notes);
  return c.json({ id: options.id ?? null, workspace: view(c, ws) });
}

/** The first look at a business each day also works out what the date has changed. */
export async function openWorkspace(c: Ctx): Promise<Workspace> {
  const ws = await load(c);
  const { id, syncedOn } = c.get('business');
  if (syncedOn !== dayOf() && (await claimDay(c.get('db'), [id])).length) {
    const mails = await refreshForToday(c.get('db'), c.get('business'), ws);
    c.executionCtx.waitUntil(tryMail(c.env, mails));
  }
  return ws;
}

type Owned = 'projects' | 'people' | 'assets' | 'access' | 'credentials' | 'backups' | 'contacts' | 'tasks' | 'findings' | 'requests' | 'offboardings';

/** Ids that arrive from a browser must point at things in the same business, or a record could reach across customers. */
export async function mustBelong(c: Ctx, refs: Partial<Record<Owned, (string | null | undefined)[]>>) {
  const db = c.get('db');
  const checks = Object.entries(refs).map(([table, ids]) => ({ table: t[table as Owned], ids: [...new Set((ids ?? []).filter((x): x is string => Boolean(x)))] })).filter((x) => x.ids.length);
  if (!checks.length) return;
  const results = (await run(c, checks.map(({ table, ids }) => db.select({ id: table.id }).from(table).where(and(eq(table.businessId, c.get('business').id), sql`${table.id} in (select value from json_each(${JSON.stringify(ids)}))`))))) as { id: string }[][];
  if (results.some((rows, i) => rows.length !== checks[i]!.ids.length)) throw new Problem(422, 'unknown_reference', 'Something you chose is no longer there. Reload the page and try again.');
}

const PAGE = 100;
/**
 * One page of the record of who did what, newest first. Things saved together
 * share a time, so a page carries on from a time and an id, and nothing is missed.
 * People can call themselves anything, so their email address is shown as well.
 * Customers never see one that belongs to our staff.
 */
export async function recordPage(c: Ctx, where: SQL, options: { ours?: boolean } = {}) {
  const [at = '', id = ''] = (c.req.query('before') || '9999~').split('~');
  const a = t.auditLog;
  const entries = await c.get('db').select({
    id: a.id, actor: a.actor, staff: a.staff, action: a.action, subject: a.subject, at: a.at, business: t.businesses.name,
    email: options.ours ? t.users.email : sql<string | null>`case when ${a.staff} then null else ${t.users.email} end`,
  }).from(a).leftJoin(t.businesses, eq(t.businesses.id, a.businessId)).leftJoin(t.users, eq(t.users.id, a.actorId))
    .where(and(where, sql`(${a.at}, ${a.id}) < (${at}, ${id})`)).orderBy(desc(a.at), desc(a.id)).limit(PAGE);
  const last = entries.at(-1);
  return { entries: options.ours ? await withNames(c.get('db'), entries) : entries, next: entries.length === PAGE ? `${last!.at}~${last!.id}` : null };
}

/**
 * Our own record keeps the ids of customers and draft findings, not their names, because it outlives them.
 * The names are looked up when somebody reads it, so they go when the customer does.
 */
async function withNames<E extends { subject: string }>(db: Db, entries: E[]): Promise<E[]> {
  const ids = JSON.stringify(entries.map((e) => e.subject).filter((s) => OURS.test(s)));
  if (ids === '[]') return entries;
  const [customers, findings] = await db.batch([
    db.select({ id: t.businesses.id, name: t.businesses.name }).from(t.businesses).where(sql`${t.businesses.id} in (select value from json_each(${ids}))`),
    db.select({ id: t.findings.id, name: t.findings.title }).from(t.findings).where(sql`${t.findings.id} in (select value from json_each(${ids}))`),
  ]);
  const names = new Map([...customers, ...findings].map((x) => [x.id, x.name]));
  return entries.map((e) => (OURS.test(e.subject) ? { ...e, subject: names.get(e.subject) ?? '(name not kept)' } : e));
}
const OURS = /^(?:biz|fnd)_[0-9a-z]{20}$/;

type Note = { title: string; body?: string; link: string };
/** People who can be told about something, other than the one who did it. */
export async function notify(c: Ctx, who: { userId?: string; managers?: boolean }, note: Note): Promise<{ statements: Statement[]; emails: string[] }> {
  const db = c.get('db');
  const bid = c.get('business').id;
  const where: (SQL | undefined)[] = [eq(t.memberships.businessId, bid)];
  if (who.userId) where.push(eq(t.memberships.userId, who.userId));
  if (who.managers) where.push(inArray(t.memberships.role, ['owner', 'admin']));
  const people = (await db.select({ userId: t.users.id, email: t.users.email }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId)).where(and(...where)))
    .filter((p) => p.userId !== c.get('user').id);
  return {
    statements: people.map((p) => db.insert(t.notifications).values({ id: newId('ntf'), businessId: bid, userId: p.userId, title: note.title, body: note.body ?? '', link: note.link })),
    emails: people.map((p) => p.email),
  };
}

/**
 * Tells one person in the app, and by email once everything has been saved.
 * Somebody handing out a long list doesn't need to fill an inbox. All of it is in the app.
 */
export async function tell(c: Ctx, userId: string, note: Note, mail: Omit<Mail, 'to'>) {
  const { statements, emails } = await notify(c, { userId }, note);
  const quiet = emails.length > 0 && !(await within(c, 'tell-team', c.get('user').id, 40, 60));
  return { statements, send: () => { if (!quiet) c.executionCtx.waitUntil(tryMail(c.env, emails.map((to) => ({ to, ...mail })))); } };
}
