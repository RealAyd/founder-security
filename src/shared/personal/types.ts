import { z } from 'zod';
import type { Status } from '../assessment/types.ts';
import { listOf, plural } from '../dates.ts';
import { email } from '../model.ts';
import { type Breach, mustAct, PWNED } from './breaches.ts';
import { STEPS, type Ticks } from './parts.ts';

/**
 * The personal check inside the app. It belongs to one person, not to a business: nobody they work with can see it,
 * and neither can we from the staff console. The only addresses looked up are ones that person has shown are theirs.
 */

/** The address they sign in with, and two more. */
export const MOST_EMAILS = 3;

/** What anybody who knows an address can see on Gravatar. We keep which of these are filled in, never what they say. */
export const PROFILE = {
  photo: 'your photo', name: 'your name', place: 'where you live', work: 'your job', about: 'what you’ve written about yourself', accounts: 'your accounts on other websites',
} as const;
export type ProfilePart = keyof typeof PROFILE;
export type Profile = { url: string; shows: ProfilePart[] };
export const profileShows = (p: Profile) => listOf(p.shows.map((s) => PROFILE[s]));
export const GRAVATAR = { edit: 'https://gravatar.com/profile', close: 'https://support.gravatar.com/managing-account-settings/close-account/' } as const;

/** `busy` and `couldnt` mean we don't know. Whatever was found before is still there. */
export type LookResult = 'ok' | 'busy' | 'couldnt';

export type EmailLeak = { id: string; breach: Breach; foundAt: string; doneAt: string | null };
export type PersonalEmail = {
  id: string;
  email: string;
  checkedAt: string | null;
  result: LookResult | null;
  /** Null when there's nothing there, or we couldn't look. */
  profile: Profile | null;
  leaks: EmailLeak[];
};
export type Personal = { emails: PersonalEmail[]; steps: Ticks; news: boolean };

export const openLeaks = (p: Pick<Personal, 'emails'>) => p.emails.flatMap((e) => e.leaks).filter((l) => !l.doneAt);
/** What the window on the page counts, and the number beside its name in the menu. */
export const toSortOut = (p: Pick<Personal, 'emails'>) => openLeaks(p).filter((l) => mustAct(l.breach)).length;
/** We tick the first step for them, once we've had an answer about every address. */
export function ticksOf({ emails, steps }: Personal): Ticks {
  const looked = emails.map((e) => e.checkedAt).filter((at) => at !== null);
  return looked.length && looked.length === emails.length ? { leaks: looked[0]!, ...steps } : steps;
}

/** How one address stands: a few words, then what they mean. It never says more than we know. */
export function standing(e: Pick<PersonalEmail, 'checkedAt' | 'result' | 'leaks'>): { tone: Status; words: string; more: string } {
  const failed = e.result === 'busy' ? `${PWNED.name} was too busy to answer. We’ll try again in a few minutes, so you don’t have to wait.` : e.result === 'couldnt' ? `We couldn’t get an answer from ${PWNED.name}. We’ll try again in a few hours, so you don’t have to wait.` : '';
  if (!e.checkedAt) return { tone: 'unverified', words: 'We don’t know yet', more: failed || 'We haven’t looked it up yet.' };
  const open = toSortOut({ emails: [e as PersonalEmail] });
  const more = e.leaks.length ? `This address was in ${plural(e.leaks.length, 'leak')} that we know about.` : 'It isn’t in any leak we can see. That doesn’t mean it’s never been in one: not every leak gets noticed.';
  return { tone: open ? 'attention' : 'good', words: open ? `${open} to sort out` : e.leaks.length ? 'Nothing left to sort out' : 'Nothing found', more: failed ? `${more} ${failed}` : more };
}

/* ---------- What a request may say ---------- */

export const addEmailInput = z.object({ email });
export const doneInput = z.object({ done: z.boolean() });
export const newsInput = z.object({ news: z.boolean() });
export const stepsInput = doneInput.extend({ steps: z.array(z.enum([...STEPS.keys()] as [string, ...string[]])).min(1).max(STEPS.size) });
/** Looking for a company on the list of those that have been hacked. */
export const companyInput = z.object({ company: z.string().trim().min(2, 'Type at least two letters of its name.').max(60, 'That’s longer than any name on the list.') });
export type CompanyReply = { companies: Breach[]; /** False until we've been able to fetch the list. */ ready: boolean };
