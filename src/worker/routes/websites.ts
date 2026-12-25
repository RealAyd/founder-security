import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { leaveInput, lookInput, seenAs, watchInput, websiteInput } from '../../shared/watch/inputs.ts';
import { clueWords } from '../../shared/watch/proof.ts';
import { ASKS_WHO, wordsFor } from '../../shared/watch/rules.ts';
import { type SiteProblem, STEPS } from '../../shared/watch/types.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, iso, managers, MINUTE, notFound, Problem, turnedDown } from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import { actorName, audit, auditOnce, changedSince, commit, room } from '../lib/write.ts';
import { familyOf, inAnAccount, look, type Row } from '../watch/look.ts';
import { Outside } from '../watch/outside.ts';
import { findProof, proofCode } from '../watch/proof.ts';
import { easyOnDatabases, notOurselves, refusal, refuseTypingMistake } from '../watch/run.ts';
import { siteFor } from '../watch/site.ts';

async function website(c: Ctx): Promise<Row> {
  const [row] = await c.get('db').select().from(t.websites).where(and(eq(t.websites.id, c.req.param('id') ?? ''), eq(t.websites.businessId, c.get('business').id))).limit(1);
  if (!row) throw notFound('That website');
  return row;
}
const mine = (c: Ctx, row: Row) => and(eq(t.websites.id, row.id), eq(t.websites.businessId, c.get('business').id));

/** Every look costs us a visit, and costs the website one too. A website shown to be theirs has a count of its own, so strangers trying it for free can't use it up. */
async function spend(c: Ctx, row: Pick<Row, 'host' | 'domain' | 'proof'>) {
  await limit(c, 'website-look', c.get('user').id, 150, 60);
  await limit(c, 'website-checked', row.proof ? `${c.get('business').id}\n${row.host}` : row.domain, 120, 60);
}
/** Long enough for somebody to finish their own check first. If they close the page halfway, the daily watch does the rest. */
const later = () => iso(Date.now() + 30 * MINUTE);

export const websites = new Hono<App>().use(managers)
  .post('/', async (c) => {
    const { address: host, visitor } = await body(c, websiteInput, { mayContainCodes: true });
    notOurselves(c.env, host);
    const place = siteFor(host);
    if (!place) throw refusal('not_a_website');
    const db = c.get('db');
    const bid = c.get('business').id;
    const already = new Problem(409, 'already_there', 'That website is already on your list.');
    const [there] = await db.select({ id: t.websites.id }).from(t.websites).where(and(eq(t.websites.businessId, bid), eq(t.websites.host, host))).limit(1);
    if (there) throw already;
    await spend(c, { host, domain: place.domain, proof: null });
    const brought = visitor ? await proofCode(c.env, host, visitor) : '';

    const row = {
      id: newId('web'), businessId: bid, host, domain: place.domain, borrowed: Boolean(place.borrowed), code: brought && !await inAnAccount(db, host, brought) ? brought : await proofCode(c.env, host, bid), proof: null, provedAt: null,
      steps: {}, found: {}, addresses: [], facts: {}, known: {}, leads: null, watch: true, dueAt: later(), emailedAt: '', createdAt: iso(),
    } satisfies Row;
    // The first look comes before anything is saved, because it's what tells a real address from a typing mistake.
    const first = await look(c.env, db, row, 'records');
    if (first.result) refuseTypingMistake(host, first.result);
    const { onlyIf, refusal: full } = room(c, 'websites');
    try {
      return await commit(c, [db.insert(t.websites).values(row), ...first.statements, audit(c, 'website.add', host, { onlyIf })], { id: row.id, refusal: full });
    } catch (error) {
      throw turnedDown(error, 'UNIQUE constraint failed: websites.') ? already : error;
    }
  })
  .post('/:id/proof', async (c) => {
    const row = await website(c);
    await spend(c, row);
    const { proof, clue } = await findProof(new Outside(c.env), siteFor(row.host)!, row.code, await familyOf(c.get('db'), row));
    if (!proof) throw new Problem(422, 'no_code', clueWords(clue, row.borrowed), { fields: { clue } });
    return commit(c, [c.get('db').update(t.websites).set({ proof, provedAt: row.provedAt ?? iso(), dueAt: later() }).where(mine(c, row)), ...(row.proof ? [] : [audit(c, 'website.prove', row.host)])]);
  })
  .post('/:id/check', async (c) => {
    const row = await website(c);
    const { step } = await body(c, lookInput);
    if (STEPS[step].proof && !row.proof) throw refusal('not_proved');
    await spend(c, row);
    if (step === 'data') await easyOnDatabases(c, row.leads, row.businessId);
    const { statements } = await look(c.env, c.get('db'), row, step);
    return commit(c, [...statements, auditOnce(c, 'website.check', row.host, 10)]);
  })
  .patch('/:id', async (c) => {
    const row = await website(c);
    const { watch } = await body(c, watchInput);
    return commit(c, [c.get('db').update(t.websites).set({ watch, ...(watch ? { dueAt: iso() } : {}) }).where(mine(c, row)), ...(watch === row.watch ? [] : [audit(c, watch ? 'website.watch' : 'website.unwatch', row.host)])]);
  })
  .delete('/:id', async (c) => {
    const row = await website(c);
    const db = c.get('db');
    return commit(c, [
      // A job about something that's been taken off the list wasn't finished, so it goes instead of being ticked off.
      db.delete(t.tasks).where(and(eq(t.tasks.businessId, row.businessId), eq(t.tasks.kind, 'rule'), sql`${t.tasks.status} <> 'done'`, sql`${t.tasks.ruleKey} in (select 'problem:' || id from site_problems where website_id = ${row.id})`)),
      db.delete(t.websites).where(mine(c, row)), audit(c, 'website.delete', row.host),
    ]);
  });

async function problem(c: Ctx): Promise<{ p: SiteProblem; site: Row; title: string }> {
  const [row] = await c.get('db').select({ p: t.siteProblems, site: t.websites }).from(t.siteProblems).innerJoin(t.websites, eq(t.websites.id, t.siteProblems.websiteId))
    .where(and(eq(t.siteProblems.id, c.req.param('id') ?? ''), eq(t.siteProblems.businessId, c.get('business').id))).limit(1);
  if (!row) throw notFound('That');
  return { ...row, title: `${wordsFor(row.p, row.site.host).title} (${row.site.host})` };
}
const thisOne = (c: Ctx, p: SiteProblem) => and(eq(t.siteProblems.id, p.id), eq(t.siteProblems.businessId, c.get('business').id));

export const problems = new Hono<App>().use(managers)
  /** Somebody has decided to leave it as it is, or has told us that a change was theirs. */
  .post('/:id/leave', async (c) => {
    const { p, site, title } = await problem(c);
    const { note, seen } = await body(c, leaveInput);
    const wasUs = ASKS_WHO.includes(p.rule);
    if (!wasUs && note.length < 3) throw new Problem(422, 'invalid', 'Say why, so you remember later.', { fields: { note: 'Say why, so you remember later.' } });
    if (p.fixedAt || p.acceptedAt || seenAs(p) !== seen) throw changedSince();
    const db = c.get('db');
    const at = iso();
    const by = actorName(c);
    // The words are taken from what we saw, not from what's on the page, which is cut short to fit.
    const remembered = { 'nameservers-changed': ['$.nameservers', site.facts.nameservers], 'mail-changed': ['$.mail', site.facts.mail], 'sent-away': ['$.movedTo', site.facts.movedTo], 'new-address': ['$.names', [...(site.known.names ?? []), p.key]] }[p.rule as string];
    const [task] = await db.select({ id: t.tasks.id }).from(t.tasks).where(and(eq(t.tasks.businessId, c.get('business').id), eq(t.tasks.ruleKey, `problem:${p.id}`), sql`${t.tasks.status} in ('open', 'waiting')`)).limit(1);
    return commit(c, [
      db.update(t.siteProblems).set({ acceptedAt: at, acceptedBy: by, acceptedNote: note, ...(wasUs ? { fixedAt: at } : {}) }).where(and(thisOne(c, p), isNull(t.siteProblems.fixedAt), isNull(t.siteProblems.acceptedAt))),
      ...(remembered ? [db.update(t.websites).set({ known: sql`json_set(${t.websites.known}, ${remembered[0]}, json(${JSON.stringify(remembered[1] ?? null)}))` }).where(mine(c, site))] : []),
      audit(c, wasUs ? 'problem.known' : 'problem.accept', title, { onlyIf: sql`exists (select 1 from ${t.siteProblems} where ${thisOne(c, p)} and ${t.siteProblems.acceptedAt} = ${at} and ${t.siteProblems.place} = ${p.place} and ${t.siteProblems.severity} = ${p.severity})` }),
    ], { refusal: changedSince(), notes: task ? { [task.id]: wasUs ? 'You said this was you.' : `Left as it is: ${note}` } : {} });
  })
  .post('/:id/reopen', async (c) => {
    const { p, title } = await problem(c);
    if (p.fixedAt || !p.acceptedAt) throw changedSince();
    return commit(c, [
      c.get('db').update(t.siteProblems).set({ acceptedAt: null, acceptedBy: null, acceptedNote: '' }).where(and(thisOne(c, p), isNotNull(t.siteProblems.acceptedAt))),
      audit(c, 'problem.reopen', title),
    ]);
  });
