import { plainHost } from '../../shared/watch/address.ts';
import { STEPS, type Facts, type Leads, type Problem as SiteProblem, type StepId, type StepResult } from '../../shared/watch/types.ts';
import type { AppEnv } from '../env.ts';
import { fingerprint, sameText } from '../lib/crypto.ts';
import { Problem } from '../lib/http.ts';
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
import { type Site, siteFor } from './site.ts';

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
    // Owning one page under a domain says nothing about the rest of it.
    if (step === 'addresses' && proof === 'page' && place.host !== place.domain) return { refused: 'whole_domain' };
  }
  const site: Site = { ...place, before, again, leads, mark: async (secret) => (await fingerprint(env, 'website-key', `${salt}\n${secret}`)).slice(0, 12) };
  return { result: await RUN[step](out, site), proof };
}

/** Said the same way on the free page and in the app. */
export const REFUSED: Record<Extract<Ran, { refused: string }>['refused'], [status: 403 | 422, message: string]> = {
  not_a_website: [422, 'That’s only the ending that many addresses share. Enter the whole of yours, like example.co.uk.'],
  not_proved: [403, 'Your code isn’t on the website, so we stopped there. Put it back, then try again.'],
  whole_domain: [403, 'The line on your page only covers that page. To look for other addresses, use the record on your domain.'],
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

/** What one step hands to the next goes through the visitor's browser, so it's signed. Nobody can swap in a different database for us to ask. */
export async function seal(env: AppEnv, host: string, leads: Leads): Promise<string> {
  const text = JSON.stringify(leads);
  return `${await fingerprint(env, 'website-leads', `${host}\n${text}`)}.${text}`;
}
export async function unseal(env: AppEnv, host: string, sealed: string): Promise<Leads | null> {
  const at = sealed.indexOf('.');
  const text = sealed.slice(at + 1);
  return at > 0 && sameText(sealed.slice(0, at), await fingerprint(env, 'website-leads', `${host}\n${text}`)) ? (JSON.parse(text) as Leads) : null;
}
