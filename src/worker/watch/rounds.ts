import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { plural } from '../../shared/dates.ts';
import { wordsFor } from '../../shared/watch/rules.ts';
import { type Problem, SEVERITY_ORDER, type StepId, type StepRecord, stepsFor } from '../../shared/watch/types.ts';
import * as t from '../db/schema.ts';
import type { AppEnv } from '../env.ts';
import { newId } from '../lib/crypto.ts';
import { connect, DAY, type Db, iso, MINUTE } from '../lib/http.ts';
import { type Mail, tryMail } from '../lib/mail.ts';
import { type By, entry, type Statement } from '../lib/write.ts';
import { loadWorkspace, syncTasks } from '../lib/workspace.ts';
import { look, type News, type Row } from './look.ts';

/** What the record calls it, next to the names of people. */
export const WATCH: By = { actorId: null, actor: 'The daily watch', staff: false };
/** Something that may right itself, such as a website that isn't answering, gets this long before we look again and say so. */
const SECOND_LOOK = 10 * MINUTE;
/** While one run is busy with a website, no other run starts on it. */
const BUSY = 5 * MINUTE;
/** One email covers whatever else is found in this long. A website's looks come a minute apart, so it's nearly always one a day. */
const EMAIL_GAP = 6 * 60 * MINUTE;

/**
 * The daily watch. It runs every minute and looks at one thing on one website, so that each run stays inside what
 * Cloudflare's free plan allows. A website gets all of its looks once a day. People who've paid go first, then whichever
 * has waited longest, so that nobody can crowd them out with free accounts.
 */
export async function doRounds(env: AppEnv, now = Date.now(), looks = Number(env.WATCH_LOOKS) || 1): Promise<number> {
  const db = connect(env.DB);
  let done = 0;
  while (done < looks && await nextLook(env, db, now)) done += 1;
  if (done) console.log(JSON.stringify({ event: 'watch', looks: done }));
  return done;
}

async function nextLook(env: AppEnv, db: Db, now: number): Promise<boolean> {
  for (let tries = 0; tries < 10; tries += 1) {
    const due = sql`${t.websites.watch} = 1 and ${t.websites.dueAt} <= ${iso(now)}`;
    // Taking it and marking it as taken are one step, so two runs at once never take the same one.
    const [row] = await db.update(t.websites).set({ dueAt: iso(now + BUSY) }).where(and(due, sql`${t.websites.id} = (select w.id from websites w join businesses b on b.id = w.business_id where w.watch = 1 and w.due_at <= ${iso(now)} order by b.plan = 'free', w.due_at limit 1)`)).returning();
    if (!row) return false;
    const step = nextStep(row, now);
    if (step) {
      try { await visit(env, db, row, step, now); }
      catch (error) { console.error(JSON.stringify({ event: 'watch_failed', website: row.id, step, message: error instanceof Error ? error.message.split('\n')[0] : 'unknown' })); }
      return true;
    }
    // Somebody has already checked it themselves today.
    await db.update(t.websites).set({ dueAt: dueNext(row, now) }).where(eq(t.websites.id, row.id));
  }
  return false;
}

type Progress = Pick<Row, 'proof' | 'steps'>;
/** What's gone longest without a look, once a day has passed. Something we weren't sure about comes first. */
export function nextStep(row: Progress & Pick<Row, 'leads'>, now: number): StepId | null {
  const steps = stepsFor(row);
  const last = (s: StepId) => row.steps[s]?.at ?? '';
  const next = steps.find((s) => row.steps[s]?.unsure) ?? steps.filter((s) => last(s) <= iso(now - DAY)).sort((a, b) => last(a).localeCompare(last(b)))[0] ?? null;
  // Reading the code is what tells us which database to ask, and we don't keep that. So the code comes first, if it hasn't just been read.
  return next === 'data' && !row.leads && last('scripts') <= iso(now - 60 * MINUTE) ? 'scripts' : next;
}
export function dueNext(row: Progress, now: number): string {
  const steps = stepsFor(row);
  if (steps.some((s) => row.steps[s]?.unsure)) return iso(now + SECOND_LOOK);
  return steps.map((s) => (row.steps[s] ? iso(Date.parse(row.steps[s].at) + DAY) : iso(now))).sort()[0]!;
}

async function visit(env: AppEnv, db: Db, row: Row, step: StepId, now: number) {
  const here = eq(t.websites.id, row.id);
  // Written first. If this run is cut off halfway, the next one moves on instead of being cut off in the same place again.
  const cutOff: StepRecord = { at: iso(now), outcome: 'couldnt', notes: ['We started looking at this and didn’t finish. We’ll try again tomorrow, or you can check again now.'] };
  await db.update(t.websites).set({ steps: sql`json_set(${t.websites.steps}, ${`$.${step}`}, json(${JSON.stringify(cutOff)}))` }).where(here);

  const { statements, news, record } = await look(env, db, row, step, { now, careful: true });
  const due = { dueAt: dueNext({ proof: news.stopped ? null : row.proof, steps: { ...row.steps, [step]: record } }, now) };
  if (!news.fresh.length && !news.gone.length && !news.stopped) {
    await db.batch([db.update(t.websites).set(due).where(here), ...statements]);
    return;
  }

  const { told, mails } = await tell(db, row, step, news, now);
  await db.batch([
    db.update(t.websites).set({ ...due, ...(mails.length ? { emailedAt: iso(now) } : {}) }).where(here), ...statements, ...told,
    ...(news.fresh.length ? [entry(db, row.businessId, WATCH, 'website.worse', row.host)] : []),
    ...(news.gone.length ? [entry(db, row.businessId, WATCH, 'website.better', row.host)] : []),
    ...(news.stopped ? [entry(db, row.businessId, WATCH, 'website.stopped', row.host)] : []),
  ]);
  const [business] = await db.select().from(t.businesses).where(eq(t.businesses.id, row.businessId)).limit(1);
  if (business) await syncTasks(db, await loadWorkspace(db, business, { userId: '', role: 'owner' }), WATCH.actor);
  await tryMail(env, mails);
}

/** Tells the people who run the business: everything in the app, and only what can't wait by email. Emails say no more than that there's something to see. */
async function tell(db: Db, row: Row, step: StepId, news: News, now: number): Promise<{ told: Statement[]; mails: Mail[] }> {
  const [people, emailed] = await db.batch([
    db.select({ userId: t.users.id, email: t.users.email, reminders: t.memberships.emailReminders }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId))
      .where(and(eq(t.memberships.businessId, row.businessId), inArray(t.memberships.role, ['owner', 'admin']))),
    db.select({ id: t.websites.id }).from(t.websites).where(and(eq(t.websites.businessId, row.businessId), gt(t.websites.emailedAt, iso(now - EMAIL_GAP)))).limit(1),
  ]);
  const page = `/app/websites/${row.id}`;
  const titles = (list: Problem[]) => list.toSorted((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]).map((p) => wordsFor(p, row.host).title);
  const some = (list: string[]) => `${list.slice(0, 3).join('. ')}.${list.length > 3 ? ` And ${plural(list.length - 3, 'more thing')}.` : ''}`;
  const { fresh, gone, stopped } = news;
  const notes = [
    ...(fresh.length ? [fresh.length === 1 ? { title: titles(fresh)[0]!, body: `Our daily look saw this on ${row.host}.`, link: `${page}#${fresh[0]!.id}` } : { title: `${plural(fresh.length, 'new thing')} to put right on ${row.host}`, body: some(titles(fresh)), link: page }] : []),
    ...(gone.length ? [{ title: gone.length === 1 ? `Something’s been put right on ${row.host}` : `${plural(gone.length, 'thing')} put right on ${row.host}`, body: `We don’t see ${gone.length === 1 ? 'this' : 'these'} any more: ${some(titles(gone))}`, link: page }] : []),
    ...(stopped ? [{ title: `We can’t look at ${row.host} properly any more`, body: 'Your code isn’t on it now, so we only see what any visitor could. Put the code back and we’ll carry on.', link: page }] : []),
  ];
  const told = people.flatMap((p) => notes.map((n, i) => db.insert(t.notifications).values({ id: newId('ntf'), businessId: row.businessId, userId: p.userId, ...n, dedupe: `look:${row.id}:${step}:${now}:${i}` })));
  const cantWait = stopped || fresh.some((p) => p.severity === 'critical' || p.severity === 'high');
  const mails = !cantWait || emailed.length ? [] : people.filter((p) => p.reminders).map((p): Mail => ({
    to: p.email, subject: 'One of your websites needs your attention',
    lines: ['Our daily look at your websites found something you should know about.', 'We leave the details out of emails. Sign in to see what it is.'],
    button: { label: 'Open your websites', path: '/app/websites' }, footer: 'You can turn these reminders off in Settings.', key: `look:${row.id}:${p.userId}:${now}`,
  }));
  return { told, mails };
}
