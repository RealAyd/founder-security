import { NO_LEADS, STEPS, type Facts, type Leads, type StepId, type StepResult } from '../../shared/watch/types.ts';
import type { AppEnv } from '../env.ts';
import { fingerprint, sameText } from '../lib/crypto.ts';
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
  leads?: Leads | null;
  /** Kept with the marks made of any secrets we see, so they mean nothing to anybody else. */
  salt: string;
};
export type Ran = { result: StepResult; proof: 'dns' | 'page' | null } | { refused: 'not_a_website' | 'not_proved' | 'whole_domain' };

/**
 * Runs one step against one website. Anything past what an ordinary visitor sees needs the owner's code to be
 * there at that moment, every time, so taking the code away is enough to stop us.
 */
export async function runStep(env: AppEnv, { host, step, code, family = [], before, leads, salt }: Request, out = new Outside(env)): Promise<Ran> {
  const place = siteFor(host);
  if (!place) return { refused: 'not_a_website' };
  let proof: 'dns' | 'page' | null = null;
  if (STEPS[step].proof) {
    proof = await findProof(out, place, code, family);
    if (!proof) return { refused: 'not_proved' };
    // Owning one page under a domain says nothing about the rest of it.
    if (step === 'addresses' && proof === 'page' && place.host !== place.domain) return { refused: 'whole_domain' };
  }
  const site: Site = { ...place, before, leads: leads ?? NO_LEADS, mark: async (secret) => (await fingerprint(env, 'website-key', `${salt}\n${secret}`)).slice(0, 12) };
  return { result: await RUN[step](out, site), proof };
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
