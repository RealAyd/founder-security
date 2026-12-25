import { describe, expect, it } from 'vitest';
import { DOMAINS, servicesAt } from '../../src/shared/catalogue/domains.ts';
import { SERVICES } from '../../src/shared/catalogue/services.ts';
import { listOf } from '../../src/shared/dates.ts';
import { type Breach, mustAct, readBreach, taken, whatHappened, whatToDo } from '../../src/shared/personal/breaches.ts';
import { letterInput, removalLetter, SHOWN } from '../../src/shared/personal/letter.ts';
import { cleanTicks, PARTS, seen, STEPS } from '../../src/shared/personal/parts.ts';
import { type About, addressOf, NOBODY, phoneForms, searchesFor } from '../../src/shared/personal/searches.ts';
import { stepsInput, toSortOut } from '../../src/shared/personal/types.ts';

/** The shape Have I Been Pwned sends. */
const raw = (over: Record<string, unknown> = {}) => ({
  Name: 'Adobe', Title: 'Adobe', Domain: 'adobe.com', BreachDate: '2013-10-04', AddedDate: '2013-12-04T00:00:00Z', ModifiedDate: '2022-05-15T23:52:49Z', PwnCount: 152_445_165,
  Description: 'In October 2013, <a href="https://example.com">153 million</a> accounts…', LogoPath: 'https://logos.example/Adobe.png', DataClasses: ['Email addresses', 'Password hints', 'Passwords', 'Usernames'],
  IsVerified: true, IsFabricated: false, IsSensitive: false, IsRetired: false, IsSpamList: false, IsMalware: false, IsSubscriptionFree: false, IsStealerLog: false, ...over,
});
const breach = (over: Record<string, unknown> = {}) => readBreach(raw(over))!;

describe('the list of hacked companies', () => {
  it('keeps what matters and leaves the rest behind', () => {
    expect(breach()).toEqual({
      name: 'Adobe', title: 'Adobe', domain: 'adobe.com', on: '2013-10-04', added: '2013-12-04T00:00:00.000Z', people: 152_445_165,
      kinds: ['Email addresses', 'Password hints', 'Passwords', 'Usernames'], source: 'company', sure: true, quiet: false,
    });
  });
  it('leaves out anything withdrawn, made up or unreadable', () => {
    for (const bad of [raw({ IsRetired: true }), raw({ IsFabricated: true }), raw({ BreachDate: 'last year' }), raw({ BreachDate: '2013-13-45' }), raw({ AddedDate: 'x' }), raw({ Name: '' }), null, 'Adobe', 7]) expect(readBreach(bad)).toBeNull();
  });
  it('tells a hacked company from a list, and from a virus', () => {
    expect(breach({ Domain: '' }).source).toBe('unnamed');
    expect(breach({ IsStealerLog: true, Domain: '' }).source).toBe('malware');
    expect(breach({ IsMalware: true }).source).toBe('malware');
    // One of these carries the name of a real company, which wasn't hacked.
    expect(breach({ IsSpamList: true, Domain: 'linkedin.com' }).source).toBe('spam');
  });
  it('says what was taken in one sentence, worst first', () => {
    expect(taken(breach())).toBe('passwords, password hints, email addresses and usernames');
    expect(taken(breach({ DataClasses: ['IP addresses', 'Something brand new'] }))).toBe('IP addresses and something brand new');
    expect(taken(breach({ DataClasses: [] }))).toBe('');
  });
  it('knows which ones somebody has to act on', () => {
    const only = (...DataClasses: string[]) => mustAct(breach({ DataClasses }));
    expect(only('Email addresses', 'Names', 'Phone numbers')).toBe(false);
    expect(only('Email addresses', 'Partial credit card data')).toBe(false);
    for (const kind of ['Passwords', 'Security questions and answers', 'Auth tokens', 'Credit cards', 'Bank account numbers', 'Passport numbers', 'Driver\'s licenses']) expect(only('Email addresses', kind), kind).toBe(true);
    expect(mustAct(breach({ DataClasses: ['Email addresses'], IsStealerLog: true }))).toBe(true);
  });
  it('tells somebody to clean the device before they change a password that a virus copied', () => {
    const steps = whatToDo(breach({ IsStealerLog: true, Domain: '', DataClasses: ['Email addresses', 'Passwords'] }));
    expect(steps[0]).toContain('viruses first');
    expect(steps[1]).toContain('change your passwords');
    expect(steps.join(' ')).not.toContain('still have an account there');
  });
  it('names the company in the advice, and only when there is one', () => {
    expect(whatToDo(breach())[0]).toContain('at Adobe');
    expect(whatToDo(breach({ Domain: '', Title: 'Collection #1' })).join(' ')).not.toContain('Collection');
    expect(whatHappened(breach())).toBe('Adobe (adobe.com) was hacked in or around October 2013.');
    expect(whatHappened(breach({ IsVerified: false }))).toContain('may not be real');
  });
  it('always has something to say, whatever was taken', () => {
    const kinds = ['Email addresses', 'Passwords', 'Auth tokens', 'Security questions and answers', 'Credit cards', 'Partial credit card data', 'Bank account numbers', 'Passport numbers', 'Phone numbers', 'Dates of birth', 'Private messages', 'Brand new kind'];
    for (const flags of [{}, { Domain: '' }, { IsSpamList: true }, { IsStealerLog: true }]) for (const kind of kinds) {
      const b = breach({ ...flags, DataClasses: [kind] });
      expect(whatToDo(b).length, `${b.source} ${kind}`).toBeGreaterThan(0);
      for (const line of [...whatToDo(b), whatHappened(b)]) { expect(line).toMatch(/[.?]$/); expect(line).not.toMatch(/undefined| {2}|\bsecure\b|\bsafe\b/); }
    }
  });
});

describe('the seven parts', () => {
  const words = JSON.stringify(PARTS);
  it('has an id of its own for every step, because that’s what gets kept', () => {
    expect(PARTS).toHaveLength(7);
    expect(STEPS.size).toBe(PARTS.flatMap((p) => p.steps).length);
  });
  it('only links to real, secure addresses', () => {
    for (const { url, label } of PARTS.flatMap((p) => p.steps.flatMap((s) => s.links ?? []))) { expect(new URL(url).protocol).toBe('https:'); expect(label).toMatch(/^[A-Z1]/); }
  });
  it('never promises that somebody’s safe, and never asks for a password', () => {
    expect(words).not.toMatch(/you(?:’|')re (?:safe|secure|protected)|fully|100%|guarantee/i);
    expect(words).not.toMatch(/(?:enter|type|send us|give us) your (?:password|card|date of birth)/i);
    expect(words).not.toMatch(/["' ](?:MFA|2FA)\b/);
  });
  it('uses straight quotes nowhere, except in something to paste', () => {
    for (const s of PARTS.flatMap((p) => [p.title, p.intro, ...p.steps.flatMap((x) => [x.title, x.why, ...x.how])])) expect(s).not.toMatch(/['"]/);
  });
  it('draws each window from what’s been done, and always says the same in words', () => {
    const part = PARTS[0]!;
    const [one, ...rest] = part.steps.map((s) => s.id);
    const at = '2026-12-25T10:00:00.000Z';
    expect(seen(part, {})).toEqual({ state: 'bare', words: 'Not looked at yet' });
    expect(seen(part, { [one!]: at })).toEqual({ state: 'half', words: `1 of ${part.steps.length} done` });
    expect(seen(part, Object.fromEntries([one!, ...rest].map((id) => [id, at])))).toEqual({ state: 'drawn', words: 'You’ve been through this' });
    expect(seen(part, { [one!]: at }, 2)).toEqual({ state: 'lit', words: '2 things to sort out' });
    expect(seen(part, {}, 1).words).toBe('1 thing to sort out');
  });
  it('drops ticks it has no words for', () => {
    expect(cleanTicks({ search: '2026-12-25T10:00:00.000Z', gone: '2026-12-25T10:00:00.000Z', letter: 'yes', leaks: 4 })).toEqual({ search: '2026-12-25T10:00:00.000Z' });
    for (const bad of [null, undefined, 'x', 3, []]) expect(cleanTicks(bad)).toEqual({});
    expect(stepsInput.safeParse({ steps: ['gone'], done: true }).success).toBe(false);
    expect(stepsInput.safeParse({ steps: ['search', 'letter'], done: true }).success).toBe(true);
  });
  it('counts only what has to be dealt with', () => {
    const leak = (b: Breach, doneAt: string | null = null) => ({ id: b.name, breach: b, foundAt: '2026-12-25', doneAt });
    const emails = [{ id: 'a', email: 'a@example.com', checkedAt: null, result: null, profile: null, leaks: [leak(breach()), leak(breach({ DataClasses: ['Names'] })), leak(breach(), '2026-12-25')] }];
    expect(toSortOut({ emails })).toBe(1);
  });
});

describe('searches somebody can run on themselves', () => {
  const me: About = { ...NOBODY, name: 'Jane Example', now: 'Leeds', before: 'York', work: 'Example Ltd', phone: '07700 900123', email: 'jane@example.com', usernames: 'janeex99', others: 'Jane Sample' };
  const words = (about: About) => Object.fromEntries(searchesFor(about).map((s) => [s.id, s.words]));
  it('only uses what’s been filled in', () => {
    expect(searchesFor(NOBODY)).toEqual([]);
    expect(Object.keys(words({ ...NOBODY, name: 'Jane Example' }))).toEqual(['name', 'details', 'documents', 'people', 'social', 'directors', 'gazette']);
    expect(Object.keys(words({ ...NOBODY, email: 'jane@example.com' }))).toEqual(['email']);
  });
  it('writes each one the way a search engine reads it', () => {
    const w = words(me);
    expect(w.name).toBe('"Jane Example"');
    expect(w.now).toBe('"Jane Example" "Leeds"');
    expect(w['other-0']).toBe('"Jane Sample"');
    expect(w.documents).toBe('"Jane Example" (filetype:pdf OR filetype:doc OR filetype:docx OR filetype:xls OR filetype:xlsx OR filetype:csv)');
    expect(w.people).toBe('"Jane Example" site:192.com');
    expect(w.phone).toBe('("07700900123" OR "07700 900123" OR "+44 7700 900123" OR "+447700900123")');
  });
  it('sends public records to the record itself, and everything else to the search engine that was chosen', () => {
    const find = (id: string) => searchesFor(me).find((s) => s.id === id)!;
    expect(addressOf(find('directors'), 'bing')).toBe('https://find-and-update.company-information.service.gov.uk/search/officers?q=Jane%20Example');
    expect(addressOf(find('gazette'), 'google')).toBe('https://www.thegazette.co.uk/all-notices/notice?text=%22Jane%20Example%22');
    expect(addressOf(find('now'), 'duckduckgo')).toBe('https://duckduckgo.com/?q=%22Jane%20Example%22%20%22Leeds%22');
  });
  it('can’t be broken out of with a quote mark, and copes with names from anywhere', () => {
    expect(words({ ...NOBODY, name: 'Jane "J" Example" site:evil.example' }).name).toBe('"Jane J Example site:evil.example"');
    expect(words({ ...NOBODY, name: 'Ọláìyá Ẹ̀bùn' }).name).toBe('"Ọláìyá Ẹ̀bùn"');
    expect(words({ ...NOBODY, name: '   ' })).toEqual({});
  });
  it('takes several names or usernames, and drops repeats', () => {
    const w = words({ ...NOBODY, usernames: 'one, two\none\n\nthree;four,five,six' });
    expect(Object.values(w)).toEqual(['"one"', '"two"', '"three"', '"four"']);
  });
  it('writes a phone number the ways people write them', () => {
    expect(phoneForms('+44 (0)7700 900123')).toEqual(phoneForms('07700 900123'));
    expect(phoneForms('0044 7700 900 123')).toContain('07700 900123');
    expect(phoneForms('0113 496 0000')).toEqual(['01134960000', '0113 496 0000', '+441134960000']);
    expect(phoneForms('+234 803 000 0000')).toEqual(['+234 803 000 0000', '+2348030000000']);
    for (const none of ['', '12', 'call me', '+']) expect(phoneForms(none)).toEqual([]);
  });
});

describe('the letter', () => {
  const page = 'https://people.example/jane-example?id=4';
  it('names the page, what it shows and the law, and nothing we weren’t told', () => {
    const { subject, text } = removalLetter({ name: 'Jane Example', page, shown: ['phone', 'address'] });
    expect(subject).toBe('Please delete my personal details');
    expect(text).toContain(page);
    expect(text).toContain('It shows my home address and my phone number.');
    for (const words of ['Article 17', 'Article 21', 'one month', 'please tell me why']) expect(text).toContain(words);
    expect(text.endsWith('Thank you,\nJane Example')).toBe(true);
    expect(text).not.toMatch(/date of birth|undefined/);
  });
  it('wants a real address, a name and at least one thing it shows', () => {
    const ok = { name: 'Jane', page, shown: ['photo'] };
    expect(letterInput.safeParse(ok).success).toBe(true);
    for (const bad of [{ ...ok, name: ' ' }, { ...ok, page: 'people.example' }, { ...ok, page: 'javascript:alert(1)' }, { ...ok, page: 'https://people' }, { ...ok, shown: [] }, { ...ok, shown: ['bank'] }]) expect(letterInput.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(listOf(Object.values(SHOWN))).toContain('other details about me');
  });
});

describe('which services a hacked company runs', () => {
  it('has a web address for every service we know, and for nothing else', () => {
    expect(Object.keys(DOMAINS).sort()).toEqual(SERVICES.map((x) => x.id).sort());
    for (const [id, domains] of Object.entries(DOMAINS)) {
      expect(domains.length, id).toBeGreaterThan(0);
      for (const d of domains) expect(d, id).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    }
  });
  it('goes by the whole address, so a customer’s website or a lookalike isn’t mistaken for the company', () => {
    expect(servicesAt('github.com')).toEqual(['github']);
    expect(servicesAt('LinkedIn.com')).toEqual(['linkedin']);
    for (const other of ['', 'somebody.railway.app', 'notgithub.com', 'github.com.example', 'bolt.cd', 'constructor']) expect(servicesAt(other), other).toEqual([]);
  });
});
