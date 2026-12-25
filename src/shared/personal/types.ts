import { z } from 'zod';
import { listOf } from '../dates.ts';
import { email } from '../model.ts';
import { type Breach, mustAct } from './breaches.ts';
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

/* ---------- What a request may say ---------- */

export const addEmailInput = z.object({ email });
export const doneInput = z.object({ done: z.boolean() });
export const newsInput = z.object({ news: z.boolean() });
export const stepsInput = doneInput.extend({ steps: z.array(z.enum([...STEPS.keys()] as [string, ...string[]])).min(1).max(STEPS.size) });
/** Looking for a company on the list of those that have been hacked. */
export const companyInput = z.object({ company: z.string().trim().min(2, 'Type at least two letters of its name.').max(60, 'That’s longer than any name on the list.') });
export type CompanyReply = { companies: Breach[]; /** False until we've been able to fetch the list. */ ready: boolean };
