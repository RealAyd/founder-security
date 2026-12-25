import { formatMonth, listOf } from '../dates.ts';
import type { Level } from '../levels.ts';

/**
 * Companies that have been hacked, from the public list kept by Have I Been Pwned. Their licence asks
 * for a link back to them wherever it's shown.
 */
export const PWNED = { name: 'Have I Been Pwned', url: 'https://haveibeenpwned.com/', tell: 'https://haveibeenpwned.com/NotifyMe' } as const;
export const pwnedPage = (breach: Pick<Breach, 'name'>) => `https://haveibeenpwned.com/Breach/${encodeURIComponent(breach.name)}`;

/** One company that was hacked, or one collection of stolen details. */
export type Breach = {
  /** Their own name for it, which never changes. */
  name: string;
  title: string;
  /** The company's website. Empty when the list doesn't give one. */
  domain: string;
  /** Roughly when it happened. */
  on: string;
  /** When it went on the list. */
  added: string;
  people: number;
  /** What was taken, in the list's own words. */
  kinds: string[];
  source: Source;
  /** Whether they've been able to confirm that it's real. */
  sure: boolean;
  /** Where just having an account says something private about you. They only ever tell the owner of the address, on their own website. */
  quiet: boolean;
};
export type Source = 'company' | 'unnamed' | 'malware' | 'spam';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const line = (value: unknown, most: number) => (typeof value === 'string' ? value.replace(/\p{Cc}/gu, ' ').trim().slice(0, most) : '');

/** Reads one entry as they send it. Leaves out anything that's been withdrawn or turned out to be made up, and anything we can't make sense of. */
export function readBreach(raw: unknown): Breach | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const [name, on, added] = [line(r.Name, 100), line(r.BreachDate, 10), line(r.AddedDate, 30)];
  if (!name || !DAY.test(on) || Number.isNaN(Date.parse(on)) || Number.isNaN(Date.parse(added)) || r.IsRetired === true || r.IsFabricated === true) return null;
  const domain = line(r.Domain, 253).toLowerCase();
  return {
    name, title: line(r.Title, 120) || name, domain, on, added: new Date(added).toISOString(),
    people: typeof r.PwnCount === 'number' && r.PwnCount > 0 ? Math.floor(r.PwnCount) : 0,
    kinds: Array.isArray(r.DataClasses) ? r.DataClasses.map((k) => line(k, 60)).filter(Boolean).slice(0, 60) : [],
    source: r.IsStealerLog === true || r.IsMalware === true ? 'malware' : r.IsSpamList === true ? 'spam' : domain ? 'company' : 'unnamed',
    sure: r.IsVerified === true, quiet: r.IsSensitive === true,
  };
}

/* ---------- What it means, and what to do ---------- */

type Kind = 'password' | 'answers' | 'session' | 'card' | 'card_part' | 'bank' | 'id' | 'phone' | 'fixed' | 'private';
/** New kinds turn up all the time. One that isn't here is still shown, without advice of its own. */
const KINDS: Record<Kind, string[]> = {
  password: ['Passwords', 'Historical passwords', 'Password hints', 'PINs'],
  answers: ['Security questions and answers', 'Mothers maiden names'],
  session: ['Auth tokens'],
  card: ['Credit cards', 'Credit card CVV', 'Bank card numbers'],
  card_part: ['Partial credit card data'],
  bank: ['Bank account numbers'],
  id: ['Government issued IDs', 'Partial government issued IDs', 'Passport numbers', 'Social security numbers', 'Driver\'s licenses'],
  phone: ['Phone numbers', 'Partial phone numbers'],
  fixed: ['Physical addresses', 'Dates of birth', 'Partial dates of birth', 'Places of birth'],
  private: ['Private messages', 'Email messages', 'SMS messages', 'Chat logs', 'Photos', 'Personal health data', 'AI prompts', 'Support tickets'],
};
const has = (b: Pick<Breach, 'kinds'>, kind: Kind) => b.kinds.some((k) => KINDS[kind].includes(k));

/** Something was taken that somebody could use to get in, to spend, or to pretend to be you. */
export const mustAct = (b: Breach) => b.source === 'malware' || (['password', 'answers', 'session', 'card', 'bank', 'id'] as const).some((k) => has(b, k));
/** In the same four words as everything else. Passwords stolen from somebody's own computer can't wait. */
export const levelOfBreach = (b: Breach): Level => (b.source === 'malware' ? 'critical' : mustAct(b) ? 'high' : 'low');

const small = (kind: string) => (/^[A-Z][a-z]/.test(kind) ? kind[0]!.toLowerCase() + kind.slice(1) : kind);
/** "passwords, names and phone numbers", with whatever matters most first. */
export function taken(b: Pick<Breach, 'kinds'>): string {
  const order = Object.values(KINDS).flat();
  const rank = (k: string) => { const at = order.indexOf(k); return at < 0 ? order.length : at; };
  return listOf(b.kinds.toSorted((x, y) => rank(x) - rank(y)).map(small));
}
export const when = (b: Pick<Breach, 'on'>) => formatMonth(b.on.slice(0, 7));

/** How many accounts were in it, the way people say big numbers. */
export const howMany = (b: Pick<Breach, 'people'>) => (b.people >= 1_000_000 ? `About ${Math.round(b.people / 1_000_000)} million accounts` : b.people >= 10_000 ? `About ${(Math.round(b.people / 1000) * 1000).toLocaleString('en-GB')} accounts` : b.people ? `${b.people.toLocaleString('en-GB')} ${b.people === 1 ? 'account' : 'accounts'}` : '');

/**
 * What happened, in a sentence or two. `yours` when we know their address was in it, and not only that they searched for its name.
 * Even then, we only know what was taken from everybody, not what was taken from one person.
 */
export function whatHappened(b: Breach, yours = true): string {
  const doubt = b.sure ? '' : ' Nobody’s been able to confirm this one, so it may not be real.';
  if (b.source === 'malware') return `This isn’t a company that was hacked. A virus ${yours ? 'on somebody’s computer or phone copied these details as they were typed or saved, and your address was among them' : 'on people’s computers and phones copied these details as they were typed or saved'}.${doubt}`;
  if (b.source === 'spam') return `This isn’t a company that was hacked. It’s a list that junk email is sent to${yours ? ', and your address is on it' : ''}.${doubt}`;
  if (b.source === 'unnamed') return `The list doesn’t give a website for this one. It may be details gathered from several places, not from one company you signed up to.${doubt}`;
  return `${b.title} (${b.domain}) was hacked in or around ${when(b)}.${doubt}`;
}

/** What to do about it, most important first. `title` is a company's name, so it goes in as it is. */
export function whatToDo(b: Breach): string[] {
  const out: string[] = [];
  const at = b.source === 'company' ? ` at ${b.title}` : '';
  if (b.source === 'malware') out.push('Check every computer and phone you use for viruses first. Until that’s done, a new password could be copied as well.', 'Then change your passwords, from a device you’re sure of. Start with your email.');
  else if (has(b, 'password')) out.push(at ? `Change your password${at}, if you still have an account there. If you’ve ever used the same one anywhere else, change it there too, starting with your email.` : 'Think of any password you’ve used in more than one place, and change it everywhere. Start with your email.');
  if (has(b, 'session')) out.push(`Sign out of every device${at || ' you can'}, then sign in again. Something was taken that can keep a person signed in without a password.`);
  if (has(b, 'answers')) out.push('If another account asks you the same security question, change the answer there. It doesn’t have to be true, as long as you keep it in your password manager.');
  if (has(b, 'card')) out.push('If you’ve still got the card you used, ask your bank for a new one, and look through your statements for payments you don’t know. Dialling 159 gets you to most UK banks safely.');
  if (has(b, 'card_part')) out.push('Part of a card number can’t be spent, but a caller can read it out to sound like your bank. If that happens, hang up and dial 159.');
  if (has(b, 'bank')) out.push('Tell your bank, and look for Direct Debits you didn’t set up.');
  if (has(b, 'id')) out.push('Look at your credit reports for anything you didn’t apply for. The part about your cards and credit shows you how to see them for free.');
  if (has(b, 'phone')) out.push(`Expect calls and texts that pretend to be ${at ? b.title : 'a company you know'}. Don’t use a link or a number they give you. You can forward a suspicious text to 7726.`);
  if (has(b, 'fixed')) out.push('You can’t change your date of birth, and moving house is a lot to ask. So don’t trust a caller just because they know them.');
  if (has(b, 'private')) out.push('Think about what you wrote or sent there. If it gives anything away, such as a password you once told somebody, change that too.');
  if (b.source === 'company') out.push(`Be careful with emails about this. Go to ${b.domain} yourself, not through a link. If you don’t need the account any more, close it.`);
  if (!out.length) out.push('There’s no account to fix. Expect more junk email, and don’t open links or files in it.');
  return out;
}

/* ---------- For a business's accounts ---------- */

/** What an account in the register keeps when its company turns up on the list, until somebody has dealt with it. */
export type Hacked = Pick<Breach, 'name' | 'title' | 'domain' | 'on' | 'kinds'> & {
  /** False when we only matched a name that somebody typed, so it could be another company. */
  sure: boolean;
};
export const passwordsTaken = (h: Pick<Breach, 'kinds'>) => has(h, 'password');
