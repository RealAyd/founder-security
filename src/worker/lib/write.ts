import { and, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { dayOf, formatDay } from '../../shared/dates.ts';
import type { AuditAction, Workspace } from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { newId } from './crypto.ts';
import { type Ctx, Problem } from './http.ts';
import { tryMail } from './mail.ts';
import { forContributor, loadWorkspace, refreshForToday, syncTasks } from './workspace.ts';

export type Statement = BatchItem<'sqlite'>;

export const actorName = (c: Ctx) => c.get('user').name || c.get('user').email;
/** Adds a note under the ones already there, saying who wrote it and when. */
export const addNote = (c: Ctx, notes: string, note: string) => (note ? [notes, `${formatDay(dayOf())}, ${actorName(c)}: ${note}`].filter(Boolean).join('\n\n') : notes);

export const audit = (c: Ctx, action: AuditAction, subject = '', options: { businessId?: string | null; staff?: boolean } = {}): Statement =>
  c.get('db').insert(t.auditLog).values({
    id: newId('log'), businessId: options.businessId === undefined ? (c.get('business')?.id ?? null) : options.businessId,
    actorId: c.get('user').id, actor: actorName(c), staff: options.staff ?? false, action, subject: subject.slice(0, 200),
  });

export const run = (c: Ctx, statements: Statement[]) => c.get('db').batch(statements as [Statement, ...Statement[]]);

export const load = (c: Ctx) => loadWorkspace(c.get('db'), c.get('business'), { userId: c.get('user').id, role: c.get('role') });

export const view = (c: Ctx, ws: Workspace) => (c.get('role') === 'contributor' ? forContributor(ws) : ws);

/**
 * How every change to a business happens: the change and its audit entry are
 * saved together or not at all, the action plan is brought up to date, and the
 * whole workspace goes back so the screen never shows something stale.
 */
export async function commit(c: Ctx, statements: Statement[], options: { id?: string; notes?: Record<string, string> } = {}) {
  await run(c, statements);
  const ws = await load(c);
  await syncTasks(c.get('db'), ws, actorName(c), options.notes);
  return c.json({ id: options.id ?? null, workspace: view(c, ws) });
}

/** The first look at a business each day also works out what the date has changed. */
export async function openWorkspace(c: Ctx): Promise<Workspace> {
  const ws = await load(c);
  if (c.get('business').syncedOn !== dayOf()) {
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
 */
export async function recordPage(c: Ctx, where: SQL) {
  const [at = '', id = ''] = (c.req.query('before') || '9999~').split('~');
  const a = t.auditLog;
  const entries = await c.get('db').select({ id: a.id, actor: a.actor, staff: a.staff, action: a.action, subject: a.subject, at: a.at, business: t.businesses.name }).from(a)
    .leftJoin(t.businesses, eq(t.businesses.id, a.businessId)).where(and(where, sql`(${a.at}, ${a.id}) < (${at}, ${id})`)).orderBy(desc(a.at), desc(a.id)).limit(PAGE);
  const last = entries.at(-1);
  return { entries, next: entries.length === PAGE ? `${last!.at}~${last!.id}` : null };
}

/** People who can be told about something, other than the one who did it. */
export async function notify(c: Ctx, who: { userId?: string; managers?: boolean }, note: { title: string; body?: string; link: string }): Promise<{ statements: Statement[]; emails: string[] }> {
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
