import { and, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { dayOf, plural } from '../shared/dates.ts';
import { openTasks, URGENT } from '../shared/tasks.ts';
import * as t from './db/schema.ts';
import type { AppEnv } from './env.ts';
import { connect, DAY, type Db, iso } from './lib/http.ts';
import { type Mail, tryMail } from './lib/mail.ts';
import { claimDay, loadWorkspace, refreshForToday } from './lib/workspace.ts';

/** What comfortably fits in one run. It runs several times each morning, and anyone still left is done the next time they open the app. */
const AT_MOST = 150;
const AT_ONCE = 5;

/** Each morning: work out what the date has changed, send the reminders people asked for, and delete what is no longer needed. */
export async function everyMorning(env: AppEnv, now = Date.now()): Promise<{ businesses: number; emails: number; failed: number }> {
  const db = connect(env.DB);
  const today = dayOf(new Date(now));
  await tidyUp(db, now);

  // The ones that have waited longest go first, and the ones nobody has ever opened go last.
  const businesses = await db.select().from(t.businesses).where(lt(t.businesses.syncedOn, today)).orderBy(sql`${t.businesses.syncedOn} = ''`, t.businesses.syncedOn).limit(AT_MOST);
  const monday = new Date(now).getUTCDay() === 1;
  let done = 0;
  let emails = 0;
  let failed = 0;
  for (let i = 0; i < businesses.length; i += AT_ONCE) {
    const next = businesses.slice(i, i + AT_ONCE);
    const claimed = new Set((await claimDay(db, next.map((b) => b.id), today)).map((b) => b.id));
    const results = await Promise.allSettled(next.filter((b) => claimed.has(b.id)).map(async (business) => {
      const ws = await loadWorkspace(db, business, { userId: '', role: 'owner' });
      const mails = await refreshForToday(db, business, ws, today);
      if (monday) mails.push(...await weekly(db, business.id, openTasks(ws), today));
      await tryMail(env, mails);
      return mails.length;
    }));
    done += results.length;
    for (const r of results) if (r.status === 'fulfilled') emails += r.value; else failed += 1;
  }
  console.log(JSON.stringify({ event: 'daily', businesses: done, emails, failed, more: businesses.length === AT_MOST }));
  return { businesses: done, emails, failed };
}

/** Counts only. The subject and the body never say what is wrong or with which account. */
async function weekly(db: Db, businessId: string, open: ReturnType<typeof openTasks>, today: string): Promise<Mail[]> {
  if (!open.length) return [];
  const people = await db.select({ userId: t.users.id, email: t.users.email }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId))
    .where(and(eq(t.memberships.businessId, businessId), eq(t.memberships.emailReminders, true), inArray(t.memberships.role, ['owner', 'admin'])));
  const urgent = open.filter((x) => x.priority >= URGENT).length;
  return people.map((p) => ({
    to: p.email, subject: `Your security plan: ${plural(open.length, 'task')} open`,
    lines: [`You have ${plural(open.length, 'open task')}${urgent ? `, and ${urgent === 1 ? '1 is urgent' : `${urgent} are urgent`}` : ''}. Doing one this week keeps things moving.`],
    button: { label: 'Open your action plan', path: '/app/plan' }, footer: 'You can turn these reminders off in Settings.', key: `weekly:${businessId}:${p.userId}:${today}`,
  }));
}

async function tidyUp(db: Db, now: number) {
  const at = iso(now);
  await db.batch([
    db.delete(t.loginCodes).where(lt(t.loginCodes.expiresAt, at)),
    db.delete(t.challenges).where(lt(t.challenges.expiresAt, at)),
    db.delete(t.rateLimits).where(lt(t.rateLimits.resetsAt, at)),
    db.delete(t.sessions).where(or(lt(t.sessions.expiresAt, at), lt(t.sessions.lastSeenAt, iso(now - 7 * DAY)))),
    db.delete(t.assistantUsage).where(lt(t.assistantUsage.day, dayOf(new Date(now - 60 * DAY)))),
    db.delete(t.notifications).where(lt(t.notifications.createdAt, iso(now - 180 * DAY))),
    db.delete(t.enquiries).where(lt(t.enquiries.createdAt, iso(now - 365 * DAY))),
    db.delete(t.siteProblems).where(lt(t.siteProblems.fixedAt, iso(now - 180 * DAY))),
    // Work given to someone whose invitation ran out goes back to being nobody's.
    db.update(t.tasks).set({ assigneeId: null }).where(sql`${t.tasks.assigneeId} in (select id from invites where expires_at < ${at})`),
    db.update(t.findings).set({ assigneeId: null }).where(sql`${t.findings.assigneeId} in (select id from invites where expires_at < ${at})`),
    db.delete(t.invites).where(lt(t.invites.expiresAt, at)),
  ]);
}
