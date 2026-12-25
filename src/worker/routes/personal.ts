import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { mustAct } from '../../shared/personal/breaches.ts';
import { addEmailInput, doneInput, MOST_EMAILS, newsInput, type Personal, stepsInput } from '../../shared/personal/types.ts';
import * as t from '../db/schema.ts';
import { features } from '../env.ts';
import { code, sendCode, useCode } from '../lib/codes.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, type Db, iso, notFound, Problem, signedIn } from '../lib/http.ts';
import { limit, steady } from '../lib/limits.ts';
import { shown } from '../personal/list.ts';
import { type EmailRow, lookUp } from '../personal/look.ts';

/**
 * The personal check. Everything here is found with the id of whoever's asking, and nothing here takes anybody else's.
 * It isn't written in the record of any business, because the people somebody works with read that.
 */

const me = (c: Ctx) => c.get('user').id;

async function mine(c: Ctx): Promise<Personal> {
  const [emails, leaks, steps, user] = await c.get('db').batch([
    c.get('db').select().from(t.personalEmails).where(eq(t.personalEmails.userId, me(c))).orderBy(asc(t.personalEmails.createdAt)),
    c.get('db').select({ leak: t.personalLeaks, breach: t.breaches }).from(t.personalLeaks).innerJoin(t.personalEmails, eq(t.personalEmails.id, t.personalLeaks.emailId)).innerJoin(t.breaches, eq(t.breaches.name, t.personalLeaks.breach))
      .where(eq(t.personalEmails.userId, me(c))),
    c.get('db').select().from(t.personalSteps).where(eq(t.personalSteps.userId, me(c))),
    c.get('db').select({ news: t.users.personalNews }).from(t.users).where(eq(t.users.id, me(c))),
  ]);
  return {
    emails: emails.map(({ id, email, checkedAt, result, profile }) => ({
      id, email, checkedAt, result, profile,
      // What has to be dealt with comes first, then whatever happened last.
      leaks: leaks.filter((l) => l.leak.emailId === id).map(({ leak, breach }) => ({ id: leak.id, breach: shown(breach), foundAt: leak.foundAt, doneAt: leak.doneAt }))
        .sort((a, b) => Number(Boolean(a.doneAt)) - Number(Boolean(b.doneAt)) || Number(mustAct(b.breach)) - Number(mustAct(a.breach)) || b.breach.on.localeCompare(a.breach.on)),
    })),
    steps: Object.fromEntries(steps.map((s) => [s.step, s.doneAt])), news: user[0]?.news ?? false,
  };
}

/** How many leaks somebody still has to do something about, for the number beside the page's name in the menu. */
export async function leaksToSortOut(db: Db, userId: string): Promise<number> {
  const open = await db.select({ breach: t.breaches }).from(t.personalLeaks).innerJoin(t.personalEmails, eq(t.personalEmails.id, t.personalLeaks.emailId)).innerJoin(t.breaches, eq(t.breaches.name, t.personalLeaks.breach))
    .where(and(eq(t.personalEmails.userId, userId), isNull(t.personalLeaks.doneAt)));
  return open.filter((o) => mustAct(shown(o.breach))).length;
}

function mustBeOn(c: Ctx) {
  if (!features(c.env).leaks) throw new Problem(503, 'not_on', 'We can’t look addresses up yet. You can do it yourself on Have I Been Pwned.');
}
const full = () => new Problem(403, 'full', `You can have up to ${MOST_EMAILS} addresses here. Take one off to make room.`);
const mineOnly = (c: Ctx, id: string) => and(eq(t.personalEmails.id, id), eq(t.personalEmails.userId, me(c)));

/** Every look costs a request to somebody else's service, whoever asked for it. */
async function look(c: Ctx, row: Pick<EmailRow, 'id' | 'email'>) {
  await limit(c, 'leak-look', me(c), 20, 60);
  await lookUp(c.env, c.get('db'), row);
}

/** Only called with an address that's just been shown to be theirs: the one they sign in with, or one that a code came back from. */
async function add(c: Ctx, email: string) {
  const id = newId('eml');
  const now = iso();
  // Counted as it's saved, so that two sent at the same moment can't both slip in.
  const [row] = await c.get('db').insert(t.personalEmails).select(sql`select ${id}, ${me(c)}, ${email}, null, ${now}, null, null, ${now} where (select count(*) from personal_emails where user_id = ${me(c)}) < ${MOST_EMAILS}`)
    .onConflictDoNothing().returning({ id: t.personalEmails.id, email: t.personalEmails.email });
  if (row) { await look(c, row); return; }
  const [already] = await c.get('db').select({ id: t.personalEmails.id }).from(t.personalEmails).where(and(eq(t.personalEmails.userId, me(c)), eq(t.personalEmails.email, email)));
  if (!already) throw full();
}

export const personal = new Hono<App>()
  .use(signedIn, steady)
  .get('/', async (c) => c.json(await mine(c)))
  .patch('/', async (c) => {
    const { news } = await body(c, newsInput);
    await c.get('db').update(t.users).set({ personalNews: news }).where(eq(t.users.id, me(c)));
    return c.json(await mine(c));
  })
  .post('/steps', async (c) => {
    const { steps, done } = await body(c, stepsInput);
    const list = JSON.stringify([...new Set(steps)]);
    if (done) await c.get('db').insert(t.personalSteps).select(sql`select ${me(c)}, value, ${iso()} from json_each(${list}) where true`).onConflictDoNothing();
    else await c.get('db').delete(t.personalSteps).where(and(eq(t.personalSteps.userId, me(c)), sql`${t.personalSteps.step} in (select value from json_each(${list}))`));
    return c.json(await mine(c));
  })

  .post('/emails', async (c) => {
    mustBeOn(c);
    const { email } = await body(c, addEmailInput);
    const have = await c.get('db').select({ email: t.personalEmails.email }).from(t.personalEmails).where(eq(t.personalEmails.userId, me(c)));
    if (have.some((h) => h.email === email)) throw new Problem(409, 'already', 'That address is already here.', { fields: { email: 'That address is already here.' } });
    if (have.length >= MOST_EMAILS) throw full();
    if (email === c.get('user').email) { await add(c, email); return c.json({ sent: false, personal: await mine(c) }); }
    // It might not be theirs, so the person it belongs to has to be the one who agrees.
    await limit(c, 'personal-email', me(c), 5, 60);
    await limit(c, 'code-email', email, 30, 60);
    await sendCode(c, email, 'personal_email', me(c));
    return c.json({ sent: true, personal: null });
  })
  .post('/emails/verify', async (c) => {
    mustBeOn(c);
    const input = await body(c, z.object({ code }), { mayContainCodes: true });
    await add(c, await useCode(c, input.code, 'personal_email', me(c)));
    return c.json(await mine(c));
  })
  .post('/emails/:id/check', async (c) => {
    mustBeOn(c);
    const [row] = await c.get('db').select().from(t.personalEmails).where(mineOnly(c, c.req.param('id')));
    if (!row) throw notFound();
    await look(c, row);
    return c.json(await mine(c));
  })
  .delete('/emails/:id', async (c) => {
    const gone = await c.get('db').delete(t.personalEmails).where(mineOnly(c, c.req.param('id'))).returning({ id: t.personalEmails.id });
    if (!gone.length) throw notFound();
    return c.json(await mine(c));
  })
  .post('/leaks/:id', async (c) => {
    const { done } = await body(c, doneInput);
    const changed = await c.get('db').update(t.personalLeaks).set({ doneAt: done ? iso() : null })
      .where(and(eq(t.personalLeaks.id, c.req.param('id')), sql`${t.personalLeaks.emailId} in (select id from personal_emails where user_id = ${me(c)})`)).returning({ id: t.personalLeaks.id });
    if (!changed.length) throw notFound();
    return c.json(await mine(c));
  });
