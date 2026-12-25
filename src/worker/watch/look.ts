import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { clueWords } from '../../shared/watch/proof.ts';
import { together } from '../../shared/watch/results.ts';
import { CAN_PASS } from '../../shared/watch/rules.ts';
import { type Problem, SEVERITY_ORDER, type SiteProblem, type StepId, type StepRecord, type StepResult } from '../../shared/watch/types.ts';
import * as t from '../db/schema.ts';
import type { AppEnv } from '../env.ts';
import { newId } from '../lib/crypto.ts';
import { type Db, iso } from '../lib/http.ts';
import type { Statement } from '../lib/write.ts';
import { REFUSED, runStep } from './run.ts';

export type Row = typeof t.websites.$inferSelect;
export type News = {
  /** New since last time, back again, or more serious than it was. */
  fresh: (Problem & { id: string })[];
  gone: SiteProblem[];
  /** The code isn't on the website any more, so we've stopped looking at everything that needs it. */
  stopped: boolean;
};
export type Look = { statements: Statement[]; news: News; /** What's now kept about this step. */ record: StepRecord; result: StepResult | null };

const QUIET: News = { fresh: [], gone: [], stopped: false };
const nameOf = (p: Pick<Problem, 'rule' | 'key'>) => `${p.rule}:${p.key}`;

/** The codes of this business's other websites on the same domain. A record put there for one of them covers them all. */
export const familyOf = async (db: Db, row: Pick<Row, 'id' | 'businessId' | 'domain'>) =>
  (await db.select({ code: t.websites.code }).from(t.websites).where(and(eq(t.websites.businessId, row.businessId), eq(t.websites.domain, row.domain), ne(t.websites.id, row.id)))).map((w) => w.code);

/**
 * Whether this code already belongs to a website in somebody's account. From then on, only the people in that account see
 * past the front page. Without this, somebody who had left the business could carry on looking, if it was them who put the code up.
 */
export const inAnAccount = async (db: Db, host: string, code: string) =>
  (await db.select({ id: t.websites.id }).from(t.websites).where(and(eq(t.websites.host, host), eq(t.websites.code, code))).limit(1)).length > 0;

/**
 * Looks at one thing on a website that somebody has added, and works out what to write down. Saving is left to
 * the caller, so that it's saved together with a line in the record. `careful` is for when nobody's waiting: it
 * asks for a second look before saying something that may put itself right, such as a website being down.
 */
export async function look(env: AppEnv, db: Db, row: Row, step: StepId, { now = Date.now(), careful = false } = {}): Promise<Look> {
  const [family, problems] = await Promise.all([familyOf(db, row), db.select().from(t.siteProblems).where(eq(t.siteProblems.websiteId, row.id))]);
  const open = problems.filter((p) => !p.fixedAt);
  const ran = await runStep(env, { host: row.host, step, code: row.code, family, before: row.known, again: open, leads: row.leads, salt: row.businessId });

  const at = iso(now);
  const here = eq(t.websites.id, row.id);
  const kept = (r: StepRecord) => sql`json_set(${t.websites.steps}, ${`$.${step}`}, json(${JSON.stringify(r)}))`;
  const last = row.steps[step];
  /** Nothing's said yet. The record only shows that we'll be back in a few minutes. */
  const lookTwice = (): Look => {
    const record: StepRecord = { ...(last ?? { at, outcome: 'couldnt', notes: [] }), unsure: true };
    return { statements: [db.update(t.websites).set({ steps: kept(record) }).where(here)], news: QUIET, record, result: null };
  };

  if ('refused' in ran) {
    const gone = ran.refused === 'not_proved' && ran.gone;
    if (gone && careful && !last?.unsure) return lookTwice();
    const note = ran.refused !== 'not_proved' ? REFUSED[ran.refused][1] : gone ? REFUSED.not_proved[1] : clueWords(ran.clue, row.borrowed);
    const record: StepRecord = { at, outcome: 'couldnt', notes: [note] };
    return {
      statements: [db.update(t.websites).set({ steps: kept(record), ...(gone ? { proof: null, provedAt: null, leads: null } : {}) }).where(here)],
      news: { ...QUIET, stopped: gone && row.proof !== null }, record, result: null,
    };
  }

  const { result, proof } = ran;
  const was = new Map(problems.map((p) => [nameOf(p), p]));
  if (careful && !last?.unsure && result.problems.some((p) => CAN_PASS.includes(p.rule) && !open.some((o) => nameOf(o) === nameOf(p)))) return lookTwice();

  const seen = result.problems.map((p) => ({ ...p, id: was.get(nameOf(p))?.id ?? newId('prb') }));
  const checked = new Set(result.checked);
  const news: News = {
    fresh: seen.filter((p) => { const w = was.get(nameOf(p)); return !w || w.fixedAt !== null || SEVERITY_ORDER[p.severity] < SEVERITY_ORDER[w.severity]; }),
    gone: open.filter((p) => (checked.has(p.rule) || checked.has(nameOf(p))) && !seen.some((s) => s.id === p.id)),
    stopped: false,
  };

  const record: StepRecord = { at, outcome: result.outcome, notes: result.notes };
  const found = result.outcome === 'done' ? result.found : together(result.found, row.found[step] ?? []);
  const { names, ...facts } = result.facts;
  // The first thing we see is what the owner is taken to be happy with. After that, only they can change it.
  const known: Row['known'] = {
    ...(facts.nameservers?.length && !row.known.nameservers?.length ? { nameservers: facts.nameservers } : {}),
    ...(facts.mail?.length && !row.known.mail?.length ? { mail: facts.mail } : {}),
    ...(facts.movedTo !== undefined && row.known.movedTo === undefined ? { movedTo: facts.movedTo } : {}),
    ...(names && !row.known.names ? { names } : {}),
  };
  return {
    statements: [
      ...(seen.length ? [saveProblems(db, row, seen, at)] : []),
      ...(news.gone.length ? [db.update(t.siteProblems).set({ fixedAt: at }).where(and(eq(t.siteProblems.websiteId, row.id), isNull(t.siteProblems.fixedAt), sql`${t.siteProblems.id} in (select value from json_each(${JSON.stringify(news.gone.map((p) => p.id))}))`))] : []),
      db.update(t.websites).set({
        steps: kept(record),
        facts: sql`json_patch(${t.websites.facts}, ${JSON.stringify(facts)})`,
        known: sql`json_patch(${t.websites.known}, ${JSON.stringify(known)})`,
        ...(found.length || result.outcome === 'done' ? { found: sql`json_set(${t.websites.found}, ${`$.${step}`}, json(${JSON.stringify(found)}))` } : {}),
        ...(result.addresses ? { addresses: result.outcome === 'done' ? result.addresses : [...result.addresses, ...row.addresses.filter((a) => !result.addresses!.some((b) => b.name === a.name))] } : {}),
        ...(step === 'scripts' ? { leads: result.leads ?? null } : step === 'data' ? { leads: null } : {}),
        ...(proof ? { proof, provedAt: row.provedAt ?? at } : {}),
      }).where(here),
    ],
    news, record, result,
  };
}

/**
 * One line for each problem. One that had been put right starts again as new. If somebody had said to leave it,
 * that stands until it gets worse. If the website was removed in the meantime, nothing is written.
 */
function saveProblems(db: Db, row: Row, seen: (Problem & { id: string })[], at: string): Statement {
  const p = t.siteProblems;
  const rank = (severity: unknown) => sql`instr('low medium high critical', ${severity})`;
  const starting = sql`(${p.fixedAt} is not null or ${rank(sql`excluded.severity`)} > ${rank(p.severity)})`;
  return db.insert(p).select(sql`
    select value->>'id', ${row.businessId}, ${row.id}, value->>'rule', value->>'key', value->>'severity', value->>'place', value->'more', ${at}, ${at}, null, null, null, ''
    from json_each(${JSON.stringify(seen)}) where exists (select 1 from ${t.websites} where ${t.websites.id} = ${row.id})`)
    .onConflictDoUpdate({
      target: [p.websiteId, p.rule, p.key],
      set: {
        severity: sql`excluded.severity`, place: sql`excluded.place`, more: sql`excluded.more`, lastSeenAt: at, fixedAt: null,
        firstSeenAt: sql`case when ${p.fixedAt} is null then ${p.firstSeenAt} else ${at} end`,
        acceptedAt: sql`case when ${starting} then null else ${p.acceptedAt} end`,
        acceptedBy: sql`case when ${starting} then null else ${p.acceptedBy} end`,
        acceptedNote: sql`case when ${starting} then '' else ${p.acceptedNote} end`,
      },
    });
}
