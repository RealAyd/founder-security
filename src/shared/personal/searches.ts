/**
 * Ready-made searches for somebody looking themselves up. Everything here runs in their own browser: what they type
 * isn't sent to us or saved. These are only searches that anybody could type, and we never see what comes back.
 */
export type About = {
  name: string;
  /** Other names they've used, one on each line. */
  others: string;
  now: string;
  before: string;
  work: string;
  phone: string;
  /** Email addresses and usernames, one on each line. */
  emails: string;
  usernames: string;
};
export const NOBODY: About = { name: '', others: '', now: '', before: '', work: '', phone: '', emails: '', usernames: '' };

export const ENGINES = {
  google: { name: 'Google', url: (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  bing: { name: 'Bing', url: (q: string) => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  duckduckgo: { name: 'DuckDuckGo', url: (q: string) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
} as const;
export type Engine = keyof typeof ENGINES;

/** `words` is what goes into the search box. A public record has a page of its own to search on instead. */
export type Search = { id: string; label: string; look: string; words: string; record?: { name: string; url: string } };

/** One line, without the quote marks that would end the phrase early. */
const plain = (s: string) => s.replace(/["“”\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
const exact = (s: string) => `"${s}"`;
const any = (words: string[]) => (words.length > 1 ? `(${words.join(' OR ')})` : words[0]!);
const lines = (s: string, most: number) => [...new Set(s.split(/[\n,;]/).map(plain).filter(Boolean))].slice(0, most);

/** The ways a number is usually written. Search engines treat each one as something different. */
export function phoneForms(typed: string): string[] {
  let digits = typed.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  // "+44 (0)7700 900123" is a common way to write a number that has no 0 in it.
  digits = digits.replace(/^\+440/, '+44');
  const uk = /^(?:\+44|0)([1-9]\d{8,9})$/.exec(digits)?.[1];
  if (!uk) return digits.replace('+', '').length >= 7 ? [...new Set([plain(typed), digits])] : [];
  // Mobiles are written 07700 900123. A landline's gap could be in several places, so it goes in without one, and as it was typed.
  const spaced = uk.startsWith('7') && uk.length === 10 ? [`0${uk.slice(0, 4)} ${uk.slice(4)}`, `+44 ${uk.slice(0, 4)} ${uk.slice(4)}`] : [plain(typed)];
  return [...new Set([`0${uk}`, ...spaced, `+44${uk}`])];
}

const SOCIAL = ['facebook.com', 'instagram.com', 'linkedin.com', 'tiktok.com', 'x.com', 'youtube.com'];

/** The searches worth doing for what somebody has filled in. Nothing they've left empty is used. */
export function searchesFor(about: About): Search[] {
  const name = plain(about.name);
  const out: Search[] = [];
  const add = (id: string, label: string, look: string, words: string, record?: Search['record']) => out.push({ id, label, look, words, record });
  if (name) {
    add('name', 'Your name', 'What a stranger sees first. Look at two or three pages of results, and at the pictures.', exact(name));
    lines(about.others, 4).forEach((other, i) => add(`other-${i}`, `The name ${other}`, 'Old pages keep old names.', exact(other)));
    if (plain(about.now)) add('now', 'Your name, with where you live', 'Clubs, planning notices, local news and lists of residents.', `${exact(name)} ${exact(plain(about.now))}`);
    if (plain(about.before)) add('before', 'Your name, with where you used to live', 'An old address helps somebody prove they’re you, and leads to the new one.', `${exact(name)} ${exact(plain(about.before))}`);
    if (plain(about.work)) add('work', 'Your name, with your work', 'Staff pages, talks and press releases, which often have a direct number.', `${exact(name)} ${exact(plain(about.work))}`);
    add('details', 'Your name, near personal details', 'Pages that put your name beside an address, a birthday or a number.', `${exact(name)} ${any(['"date of birth"', '"home address"', '"phone number"', 'born'])}`);
    add('documents', 'Your name in documents', 'Forms, minutes, lists of members and old CVs that somebody has put online.', `${exact(name)} ${any(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv'].map((t) => `filetype:${t}`))}`);
    add('people', 'People-finding sites', 'Your entry on 192.com, if you have one.', `${exact(name)} site:192.com`);
    add('social', 'Social media', 'Your own profiles, ones you’ve forgotten, and any that pretend to be you.', `${exact(name)} ${any(SOCIAL.map((s) => `site:${s}`))}`);
    add('directors', 'Company directors', 'The public record of everybody who’s run a UK company. It shows a month and year of birth, and an address for letters.', name, { name: 'Companies House', url: `https://find-and-update.company-information.service.gov.uk/search/officers?q=${encodeURIComponent(name)}` });
    add('gazette', 'Official notices', 'The Gazette prints notices about bankruptcies, wills and changes of name.', exact(name), { name: 'The Gazette', url: `https://www.thegazette.co.uk/all-notices/notice?text=${encodeURIComponent(exact(name))}` });
  }
  lines(about.usernames, 4).forEach((u, i) => add(`username-${i}`, `The username ${u}`, 'The same one in several places ties all of them to you.', exact(u)));
  const phones = phoneForms(about.phone);
  if (phones.length) add('phone', 'Your phone number', 'Old adverts, business listings and forum posts.', any(phones.map(exact)));
  lines(about.emails, 3).forEach((e, i) => add(`email-${i}`, `The address ${e}`, 'Anywhere it’s written out in full, a machine that collects addresses has it too.', exact(e)));
  return out;
}

/** Where the search opens, and what that place is called. */
export const placeOf = (s: Search, engine: Engine) => s.record ?? { name: ENGINES[engine].name, url: ENGINES[engine].url(s.words) };
