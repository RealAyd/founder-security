import { plainHost } from '../../shared/watch/address.ts';
import { STEPS, type Facts, type Leads, type Problem as SiteProblem, type StepId, type StepResult } from '../../shared/watch/types.ts';
import type { AppEnv } from '../env.ts';
import { fingerprint, sameText } from '../lib/crypto.ts';
import { type Ctx, MINUTE, Problem } from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import type { Clue } from '../../shared/watch/proof.ts';
import { addresses } from './addresses.ts';
import { data } from './data.ts';
import { doors } from './doors.ts';
import { front } from './front.ts';
import { links } from './links.ts';
import { Outside } from './outside.ts';
import { findProof } from './proof.ts';
import { records } from './records.ts';
import { scripts } from './scripts.ts';
import { asks, Notes, type Site, siteFor } from './site.ts';

const RUN: Record<StepId, (out: Outside, site: Site) => Promise<StepResult>> = { records, front, doors, scripts, data, addresses, links };

export type Request = {
  host: string;
  step: StepId;
  /** The owner's code, and those of the business's other websites on the same domain. */
  code: string;
  family?: string[];
  before?: Facts;
  again?: Pick<SiteProblem, 'rule' | 'key'>[];
  leads?: Leads | null;
  /** Kept with the marks made of any secrets we see, so they mean nothing to anybody else. */
  salt: string;
};
export type Ran = { result: StepResult; proof: 'dns' | 'page' | null } | { refused: 'not_a_website' | 'whole_domain' } | { refused: 'not_proved'; /** What stood in the way, and whether we're sure the code isn't there. */ clue: Clue; gone: boolean };

/**
 * Runs one step against one website. Anything past what an ordinary visitor sees needs the owner's code to be
 * there at that moment, every time, so taking the code away is enough to stop us.
 */
export async function runStep(env: AppEnv, { host, step, code, family = [], before, again, leads = null, salt }: Request, out = new Outside(env)): Promise<Ran> {
  const place = siteFor(host);
  if (!place) return { refused: 'not_a_website' };
  let proof: 'dns' | 'page' | null = null;
  if (STEPS[step].proof) {
    const { clue, gone, ...looked } = await findProof(out, place, code, family);
    if (!looked.proof) return { refused: 'not_proved', clue, gone };
    proof = looked.proof;
  }
  // A record covers the whole domain, and so does a line on its main address. Owning one address under it says nothing about the rest.
  const whole = proof === 'dns' || host === place.domain;
  if (step === 'addresses' && !whole) return { refused: 'whole_domain' };
  // The public records aren't on the website. Everything else is, or comes from it, and it may not want us there.
  if (step !== 'records' && (await asks(out, host)).us) return { result: new Notes(step).missed('This website asks our checker to stay away, so we did.', true).result(), proof };
  const site: Site = { ...place, whole, before, again, leads, mark: async (secret) => (await fingerprint(env, 'website-key', `${salt}\n${secret}`)).slice(0, 12) };
  return { result: await RUN[step](out, site), proof };
}

/** Said the same way on the free page and in the app. */
export const REFUSED: Record<Extract<Ran, { refused: string }>['refused'] | 'in_an_account', [status: 403 | 422, message: string]> = {
  not_a_website: [422, 'That’s only the ending that many addresses share. Enter the whole of yours, like example.co.uk.'],
  not_proved: [403, 'Your code isn’t on the website, so we stopped there. Put it back, then try again.'],
  whole_domain: [403, 'The line on your page only covers this address. To have us look for others, add the record to your domain.'],
  in_an_account: [403, 'This website is in an account now, so everything behind the front page stays in there. Sign in to see it.'],
};
export const refusal = (why: keyof typeof REFUSED) => new Problem(REFUSED[why][0], why, REFUSED[why][1]);

/** Nobody has ever registered the name, or not any more, so somebody new to us has almost always mistyped it. */
export function refuseTypingMistake(host: string, { problems, facts }: StepResult) {
  if (problems.some((p) => p.rule === 'no-address') && !facts.nameservers && !facts.registrar) throw new Problem(422, 'nothing_there', `We can’t find ${host} anywhere. Check the spelling. If it used to work, your domain may have run out, so ask the company you bought it from today.`);
}

/** A Worker can't visit the address it answers at. */
export function notOurselves(env: AppEnv, host: string) {
  if (host === plainHost(new URL(env.APP_ORIGIN).hostname)) throw new Problem(422, 'ourselves', 'That’s our own address, and our checker can’t look at itself.');
}

/**
 * A page can name anybody's database in its code, and we can't tell whose it is. So each one only hears from us so
 * often. A business has a count of its own, so strangers can't use it up.
 */
export async function easyOnDatabases(c: Ctx, leads: Leads | null, business = '') {
  for (const name of [leads?.supabase?.host, leads?.firebase?.project]) if (name) await limit(c, 'database-asked', `${business}\n${name}`, business ? 60 : 20, 60);
}

/**
 * What one step hands to the next goes through the visitor's browser, so it's signed. Nobody can swap in a different
 * database for us to ask. One step comes straight after the other, so it soon runs out, and nobody can save it for later.
 */
export async function seal(env: AppEnv, host: string, leads: Leads): Promise<string> {
  const text = JSON.stringify({ leads, until: Date.now() + 30 * MINUTE });
  return `${await fingerprint(env, 'website-leads', `${host}\n${text}`)}.${text}`;
}
export async function unseal(env: AppEnv, host: string, sealed: string): Promise<Leads | null> {
  const at = sealed.indexOf('.');
  const text = sealed.slice(at + 1);
  if (at < 1 || !sameText(sealed.slice(0, at), await fingerprint(env, 'website-leads', `${host}\n${text}`))) return null;
  const { leads, until } = JSON.parse(text) as { leads: Leads; until: number };
  return until > Date.now() ? leads : null;
}
