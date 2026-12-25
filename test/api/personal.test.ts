import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Personal } from '../../src/shared/personal/types.ts';
import { everyMorning } from '../../src/worker/daily.ts';
import { everyMinute } from '../../src/worker/minute.ts';
import { refreshList } from '../../src/worker/personal/list.ts';
import { addressRounds } from '../../src/worker/personal/rounds.ts';
import { answer, type Asked, hackedCompany, type Internet, pretendInternet, toResponse } from '../internet.ts';
import { Browser, db, emailsTo, founder, inbox, join, lastCode, must, rows, staffMember, unique } from './world.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const KEY = '0'.repeat(32);
let internet: Internet;
let asked: Asked[];
beforeEach(async () => {
  internet = pretendInternet();
  asked = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    return toResponse(answer(internet, { url: new URL(input), method, headers: new Headers(init.headers), body: String(init.body ?? '') }, asked), method);
  });
  Object.assign(env, { HIBP_API_KEY: KEY });
  for (const table of ['breaches', 'personal_emails', 'personal_steps', 'websites', 'rate_limits']) await db.exec(`delete from ${table}`);
});
afterEach(() => { vi.unstubAllGlobals(); });

const person = (email = unique('leaked')) => new Browser().signIn(email);
const mine = async (b: Browser) => (await must(b.get('/api/me/personal'))).data as Personal;
const addOwn = async (b: Browser, had: string[] = []) => { internet.had[b.email] = had; return (await must(b.post('/api/me/personal/emails', { email: b.email }))).data.personal as Personal; };
const names = (p: Personal, i = 0) => p.emails[i]!.leaks.map((l) => l.breach.title);

describe('looking up somebody’s own address', () => {
  it('works for somebody with no business, and says what was taken and when', async () => {
    const me = await person();
    expect(await mine(me)).toEqual({ emails: [], steps: {}, news: false });
    const page = await addOwn(me, ['Adobe', 'PetalandPost', 'JunkMailList', 'Stolenbyavirus']);
    // What has to be dealt with comes first, then whatever happened last.
    expect(names(page)).toEqual(['Stolen by a virus', 'Adobe', 'Petal and Post', 'Junk Mail List']);
    expect(page.emails[0]).toMatchObject({ email: me.email, result: 'ok', profile: null });
    expect(page.emails[0]!.leaks[1]!.breach).toEqual({
      name: 'Adobe', title: 'Adobe', domain: 'adobe.com', on: '2013-10-04', added: '2013-12-20T08:00:00.000Z', people: 152_445_165, kinds: ['Email addresses', 'Password hints', 'Passwords', 'Usernames'], source: 'company', sure: true, quiet: false,
    });
    expect((await must(me.get('/api/me'))).data.leaks).toBe(2);
  });

  it('asks two places and nobody else, and only one of them hears the address', async () => {
    const me = await person();
    internet.profiles[me.email] = { display_name: 'Jane', location: 'Leeds', description: 'I live at 1 Made Up Road', photo: true, verified_accounts: [{ service_type: 'github' }] };
    const page = await addOwn(me, []);
    expect(new Set(asked.map((a) => new URL(a.url).hostname))).toEqual(new Set(['haveibeenpwned.com', 'api.gravatar.com', 'gravatar.com']));
    expect(asked.filter((a) => decodeURIComponent(a.url).includes(me.email)).map((a) => new URL(a.url).hostname)).toEqual(['haveibeenpwned.com']);
    expect(asked.every((a) => a.method === 'GET' || a.method === 'HEAD')).toBe(true);
    // Which things a stranger can see, and not what they say.
    expect(page.emails[0]!.profile).toEqual({ url: 'https://gravatar.com/someone', shows: ['photo', 'name', 'place', 'about', 'accounts'] });
    const [row] = await rows<{ profile: string }>('select profile from personal_emails where email = ?', me.email);
    expect(row!.profile).not.toMatch(/Jane|Leeds|Made Up/);
  });

  it('never writes the address in a log, whatever happens', async () => {
    const me = await person();
    const said: string[] = [];
    // The tests' own post arrives through console.log, so what was there before goes back afterwards.
    const log = vi.spyOn(console, 'log');
    const before = log.getMockImplementation()!;
    const others = (['error', 'warn', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { said.push(a.join(' ')); }));
    log.mockImplementation((...a: unknown[]) => { said.push(a.join(' ')); });
    await addOwn(me, ['Adobe']);
    internet.pages[`haveibeenpwned.com/api/v3/breachedAccount/${encodeURIComponent(me.email)}`] = { status: 500, body: 'oh no' };
    const { data } = await must(me.get('/api/me/personal'));
    await must(me.post(`/api/me/personal/emails/${data.emails[0].id}/check`));
    await addressRounds(env, Date.now() + 8 * DAY);
    log.mockImplementation(before);
    others.forEach((o) => o.mockRestore());
    expect(said.length).toBeGreaterThan(0);
    expect(said.join('\n')).not.toContain(me.email);
  });

  it('keeps what it knew when it can’t get an answer, and says which it was', async () => {
    const me = await person();
    const { emails: [email] } = await addOwn(me, ['Adobe']);
    const at = `haveibeenpwned.com/api/v3/breachedAccount/${encodeURIComponent(me.email)}`;
    // A page that says "not found" means the place we asked has gone. It isn't good news.
    for (const [page, result] of [[{ status: 429 }, 'busy'], [{ status: 503 }, 'couldnt'], [{ status: 401 }, 'couldnt'], [{ status: 404, body: '<h1>Not found</h1>' }, 'couldnt'], [{ status: 200, body: '<html>' }, 'couldnt']] as const) {
      internet.pages[at] = page;
      const { data } = await must(me.post(`/api/me/personal/emails/${email!.id}/check`));
      expect(data.emails[0].result, JSON.stringify(page)).toBe(result);
      expect(names(data)).toEqual(['Adobe']);
      expect(data.emails[0].checkedAt).toBe(email!.checkedAt);
    }
    delete internet.pages[at];
    internet.had[me.email] = [];
    const { data } = await must(me.post(`/api/me/personal/emails/${email!.id}/check`));
    expect(data.emails[0]).toMatchObject({ result: 'ok', leaks: [] });
  });

  it('does without the profile when Gravatar won’t say, and still gives the rest', async () => {
    const me = await person();
    internet.pages = new Proxy(internet.pages, { get: (t, k: string) => (k.startsWith('api.gravatar.com/') ? { status: 429, body: '{}' } : t[k]) });
    expect(names(await addOwn(me, ['Adobe']))).toEqual(['Adobe']);
  });

  it('takes nobody’s address while there’s no key, and asks nothing', async () => {
    const me = await person();
    delete (env as unknown as Record<string, unknown>).HIBP_API_KEY;
    expect((await must(me.get('/api/me'))).data.features.leaks).toBe(false);
    for (const [path, input] of [['emails', { email: me.email }], ['emails/verify', { code: '12345678' }]] as const) expect((await me.post(`/api/me/personal/${path}`, input)).data.error.code).toBe('not_on');
    expect(await rows('select id from personal_emails')).toEqual([]);
    expect(await addressRounds(env)).toBe(0);
    expect(asked).toEqual([]);
  });
});

describe('an address somebody doesn’t sign in with', () => {
  it('is looked up only after a code comes back from it', async () => {
    const me = await person();
    const other = unique('old');
    internet.had[other] = ['Dropbox'];
    expect((await must(me.post('/api/me/personal/emails', { email: other.toUpperCase() }))).data).toEqual({ sent: true, personal: null });
    expect(asked).toEqual([]);
    expect((await mine(me)).emails).toEqual([]);
    const mail = emailsTo(other).at(-1)!;
    expect(mail.subject).toBe('Is this address yours?');
    expect(mail.text).not.toContain(me.email);
    expect((await me.post('/api/me/personal/emails/verify', { code: '00000000' })).status).toBe(400);
    const { data } = await must(me.post('/api/me/personal/emails/verify', { code: lastCode(other) }));
    expect(data.emails.map((e: { email: string }) => e.email)).toEqual([other]);
    expect(names(data)).toEqual(['Dropbox']);
  });

  it('can’t be claimed with a code meant for something else, or by somebody else', async () => {
    const [me, them] = [await person(), await person()];
    const other = unique('old');
    await must(me.post('/api/me/personal/emails', { email: other }));
    // Another person, even with this browser's cookie, isn't who the code was made for.
    const flow = [...me.cookies].find(([k]) => k.includes('flow'))!;
    them.cookies.set(...flow);
    expect((await them.post('/api/me/personal/emails/verify', { code: lastCode(other) })).status).toBe(400);
    // Nor does it change the address somebody signs in with, or sign anybody in.
    expect((await me.post('/api/me/security/email/verify', { code: lastCode(other) })).status).toBe(400);
    const nobody = new Browser();
    nobody.cookies.set(...flow);
    expect((await nobody.post('/api/auth/code/verify', { code: lastCode(other) })).status).toBe(400);
  });

  it('stops at three, however quickly they’re sent, and won’t take the same one twice', async () => {
    const me = await person();
    await addOwn(me);
    expect((await me.post('/api/me/personal/emails', { email: me.email })).data.error.code).toBe('already');
    for (const _ of [1, 2]) { const other = unique('old'); await must(me.post('/api/me/personal/emails', { email: other })); await must(me.post('/api/me/personal/emails/verify', { code: lastCode(other) })); }
    expect((await me.post('/api/me/personal/emails', { email: unique('old') })).data.error.code).toBe('full');
    expect((await mine(me)).emails).toHaveLength(3);

    // Asked for while there was room, and answered when there wasn't.
    const late = unique('late');
    await db.prepare('delete from personal_emails where email = ?').bind(me.email).run();
    await must(me.post('/api/me/personal/emails', { email: late }));
    await must(addOwn(me).then((data) => ({ status: 200, data, headers: new Headers() })).catch(() => ({ status: 200, data: null, headers: new Headers() })));
    expect((await mine(me)).emails.length).toBe(3);
    expect((await me.post('/api/me/personal/emails/verify', { code: lastCode(late) })).data.error.code).toBe('full');
    expect((await mine(me)).emails.map((e) => e.email)).not.toContain(late);
  });

  it('can’t be used to fill a stranger’s inbox', async () => {
    const me = await person();
    const replies = [];
    for (let i = 0; i < 6; i += 1) replies.push((await me.post('/api/me/personal/emails', { email: `stranger-${i}@example.test` })).status);
    expect(replies).toEqual([200, 200, 200, 200, 200, 429]);
  });
});

describe('who can see it', () => {
  it('is only ever the person themselves', async () => {
    const boss = await founder();
    const admin = await join(boss, 'admin');
    const helper = await join(boss, 'contributor');
    const staff = await staffMember();
    const page = await addOwn(boss.browser, ['Adobe', 'Dropbox']);
    await must(boss.browser.post('/api/me/personal/steps', { steps: ['search'], done: true }));
    const [email, leak] = [page.emails[0]!.id, page.emails[0]!.leaks[0]!.id];

    for (const other of [admin, helper, staff]) {
      expect(await mine(other)).toEqual({ emails: [], steps: {}, news: false });
      expect((await other.post(`/api/me/personal/emails/${email}/check`)).status).toBe(404);
      expect((await other.del(`/api/me/personal/emails/${email}`)).status).toBe(404);
      expect((await other.post(`/api/me/personal/leaks/${leak}`, { done: true })).status).toBe(404);
      expect((await must(other.get('/api/me'))).data.leaks).toBe(0);
    }
    expect((await new Browser().get('/api/me/personal')).status).toBe(401);
    // Nothing about it reaches the business, its record or the people in it.
    const seen = JSON.stringify([
      (await must(admin.get(`${boss.at}/workspace`))).data, (await must(admin.get(`${boss.at}/record`))).data, (await must(admin.get(`${boss.at}/notifications`))).data, (await must(staff.get('/api/staff/customers'))).data, (await must(staff.get('/api/staff/record'))).data,
    ]);
    expect(seen).not.toMatch(/Adobe|Dropbox|personal check/i);
    expect(names(await mine(boss.browser))).toEqual(['Adobe', 'Dropbox']);
    // Somebody who's only here to help has one of their own, like everybody else.
    expect(names(await addOwn(helper, ['Quillmart']))).toEqual(['Quillmart']);
  });

  it('goes when they take the address off, and when they close their account', async () => {
    const me = await person();
    const { emails: [email] } = await addOwn(me, ['Adobe']);
    await must(me.del(`/api/me/personal/emails/${email!.id}`));
    expect(await rows('select id from personal_leaks where email_id = ?', email!.id)).toEqual([]);
    await addOwn(me, ['Adobe']);
    await must(me.post('/api/me/personal/steps', { steps: ['search', 'letter'], done: true }));
    await must(me.del('/api/me', { email: me.email }));
    for (const table of ['personal_emails', 'personal_leaks', 'personal_steps']) expect(await rows(`select * from ${table}`), table).toEqual([]);
  });
});

describe('what somebody’s been through', () => {
  it('keeps the steps they’ve finished, and nothing it hasn’t heard of', async () => {
    const me = await person();
    const { data } = await must(me.post('/api/me/personal/steps', { steps: ['search', 'letter', 'search'], done: true }));
    expect(Object.keys(data.steps).sort()).toEqual(['letter', 'search']);
    expect(Object.keys((await must(me.post('/api/me/personal/steps', { steps: ['search'], done: false }))).data.steps)).toEqual(['letter']);
    // Finishing one twice keeps the first date.
    const [before] = await rows<{ done_at: string }>('select done_at from personal_steps');
    await must(me.post('/api/me/personal/steps', { steps: ['letter'], done: true }));
    expect((await rows<{ done_at: string }>('select done_at from personal_steps'))[0]).toEqual(before);
    for (const bad of [{ steps: ['made-up'], done: true }, { steps: [], done: true }, { steps: 'search', done: true }, { steps: ['search'] }]) expect((await me.post('/api/me/personal/steps', bad)).status, JSON.stringify(bad)).toBe(422);
  });

  it('remembers which leaks have been dealt with, even after looking again', async () => {
    const me = await person();
    const { emails: [email] } = await addOwn(me, ['Adobe', 'Dropbox']);
    await must(me.post(`/api/me/personal/leaks/${email!.leaks[0]!.id}`, { done: true }));
    expect((await must(me.get('/api/me'))).data.leaks).toBe(1);
    // One's been withdrawn from the list since, and there's a new one.
    internet.had[me.email] = ['Adobe', 'Quillmart'];
    const { data } = await must(me.post(`/api/me/personal/emails/${email!.id}/check`));
    expect(data.emails[0].leaks.map((l: { breach: { title: string }; doneAt: string | null }) => [l.breach.title, Boolean(l.doneAt)])).toEqual([['Quillmart', false], ['Adobe', true]]);
    await must(me.post(`/api/me/personal/leaks/${email!.leaks[0]!.id}`, { done: false }));
    expect((await must(me.get('/api/me'))).data.leaks).toBe(2);
  });
});

describe('keeping an eye on it', () => {
  const inAWeek = Date.now() + 7 * DAY + 60 * MINUTE;

  it('looks again after a week, and says so by email only to people who asked', async () => {
    const [quiet, keen] = [await person(), await person()];
    for (const b of [quiet, keen]) await addOwn(b, ['Adobe']);
    await must(keen.patch('/api/me/personal', { news: true }));
    asked.length = 0;
    expect(await addressRounds(env, Date.now() + 6 * DAY)).toBe(0);
    expect(asked).toEqual([]);

    inbox.length = 0;
    for (const b of [quiet, keen]) internet.had[b.email] = ['Adobe', 'Quillmart'];
    expect(await addressRounds(env, inAWeek)).toBe(2);
    expect((await must(quiet.get('/api/me'))).data.leaks).toBe(2);
    expect(inbox.map((m) => m.to)).toEqual([keen.email]);
    const mail = inbox[0]!;
    expect(mail.subject).toBe('Something new in your personal check');
    expect(`${mail.subject} ${mail.text}`).not.toMatch(/Quillmart|Adobe|passport|bank|hacked|leak/i);
    expect(mail.text).toContain('/app/personal');
    // Nothing new the next time, so nothing to say.
    inbox.length = 0;
    expect(await addressRounds(env, inAWeek + 8 * DAY)).toBe(2);
    expect(inbox).toEqual([]);
  });

  it('writes when the first look couldn’t be done straight away, and finds something later', async () => {
    const me = await person();
    const at = `haveibeenpwned.com/api/v3/breachedAccount/${encodeURIComponent(me.email)}`;
    internet.pages[at] = { status: 429 };
    expect((await addOwn(me, ['Adobe'])).emails[0]).toMatchObject({ result: 'busy', checkedAt: null, leaks: [] });
    await must(me.patch('/api/me/personal', { news: true }));
    delete internet.pages[at];
    inbox.length = 0;
    expect(await addressRounds(env, Date.now() + 11 * MINUTE)).toBe(1);
    expect(names(await mine(me))).toEqual(['Adobe']);
    expect(inbox.map((m) => m.to)).toEqual([me.email]);
  });

  it('doesn’t write to anybody about junk mail', async () => {
    const me = await person();
    await addOwn(me, []);
    await must(me.patch('/api/me/personal', { news: true }));
    inbox.length = 0;
    internet.had[me.email] = ['JunkMailList'];
    await addressRounds(env, inAWeek);
    expect(names(await mine(me))).toEqual(['Junk Mail List']);
    expect(inbox).toEqual([]);
  });

  it('writes to the address they sign in with, even when it’s another one that leaked', async () => {
    const me = await person();
    const other = unique('old');
    await must(me.post('/api/me/personal/emails', { email: other }));
    await must(me.post('/api/me/personal/emails/verify', { code: lastCode(other) }));
    await must(me.patch('/api/me/personal', { news: true }));
    inbox.length = 0;
    internet.had[other] = ['Dropbox'];
    await addressRounds(env, inAWeek);
    expect(inbox.map((m) => m.to)).toEqual([me.email]);
  });

  it('stops when it’s told to slow down, and comes back to the rest', async () => {
    const people = [await person(), await person(), await person()];
    for (const b of people) await addOwn(b, []);
    internet.pages = new Proxy(internet.pages, { get: (t, k: string) => (k.includes('/breachedAccount/') ? { status: 429 } : t[k]) });
    asked.length = 0;
    await addressRounds(env, inAWeek);
    expect(asked.filter((a) => a.url.includes('breachedAccount'))).toHaveLength(1);
    internet.pages = pretendInternet().pages;
    expect(await addressRounds(env, inAWeek + 11 * MINUTE)).toBe(1);
    expect(await addressRounds(env, inAWeek + 31 * MINUTE)).toBe(2);
  });

  it('takes turns with the websites, and gives the list of companies a run to itself', async () => {
    const boss = await founder();
    await must(boss.browser.post(`${boss.at}/websites`, { address: 'example.org' }));
    for (let i = 0; i < 4; i += 1) await addOwn(await person(), []);
    await refreshList(env);
    const even = Math.ceil(inAWeek / (720 * MINUTE)) * 720 * MINUTE;
    const kinds = async (at: number) => { asked.length = 0; await everyMinute(env, at); return [...new Set(asked.map((a) => new URL(a.url).pathname.split('/')[3] ?? new URL(a.url).hostname))]; };
    expect(await kinds(even)).toEqual(['latestbreach']);
    // A website when it's their turn, then addresses, then whichever still has something waiting.
    expect(await kinds(even + 2 * MINUTE)).not.toContain('breachedAccount');
    expect(await kinds(even + 3 * MINUTE)).toContain('breachedAccount');
    expect(await kinds(even + 5 * MINUTE)).toContain('breachedAccount');
    expect(await kinds(even + 7 * MINUTE)).not.toContain('breachedAccount');
    expect(asked.length).toBeGreaterThan(0);
  });
});

describe('the list of hacked companies', () => {
  const look = async (company: string, b = new Browser()) => (await must(b.post('/api/hacked-companies', { company }))).data as { ready: boolean; companies: { title: string }[] };
  const titles = async (company: string) => (await look(company)).companies.map((c) => c.title);

  it('answers anybody, without a key or an account, and fetches the list for whoever asks first', async () => {
    delete (env as unknown as Record<string, unknown>).HIBP_API_KEY;
    expect(await look('adobe')).toMatchObject({ ready: true, companies: [{ title: 'Adobe', domain: 'adobe.com', on: '2013-10-04' }] });
    expect(asked.map((a) => new URL(a.url).pathname)).toEqual(['/api/v3/latestbreach', '/api/v3/breaches']);
    asked.length = 0;
    expect(await titles('dropbox.com')).toEqual(['Dropbox']);
    // What somebody's looking for never goes any further than us.
    expect(asked).toEqual([]);
  });

  it('finds a name however it’s typed, closest first', async () => {
    await refreshList(env);
    expect(await titles('https://www.adobe.com/uk/products')).toEqual(['Adobe']);
    expect(await titles('my fitness')).toEqual(['MyFitness Diary']);
    expect(await titles('PETAL-and-post')).toEqual(['Petal and Post']);
    // With nothing to choose between them, the biggest comes first.
    expect((await titles('example')).slice(0, 2)).toEqual(['MyFitness Diary', 'Petal and Post']);
    expect(await titles('zzz')).toEqual([]);
    for (const odd of ['%%', '__', '\' or 1=1 --', '- -']) expect(await titles(odd), odd).toEqual([]);
  });

  it('leaves out what was made up or taken back, and says so when it has no list', async () => {
    await refreshList(env);
    expect(await titles('never happened')).toEqual([]);
    expect(await titles('taken back')).toEqual([]);
    for (const table of ['breaches', 'rate_limits']) await db.exec(`delete from ${table}`);
    internet.pages['haveibeenpwned.com/api/v3/latestbreach'] = { status: 503 };
    expect(await look('adobe')).toEqual({ ready: false, companies: [] });
    // The next person doesn't make us ask again straight away.
    asked.length = 0;
    expect(await look('adobe')).toEqual({ ready: false, companies: [] });
    expect(asked).toEqual([]);
  });

  it('turns away a password, a very long name, and somebody who never stops', async () => {
    await refreshList(env);
    const b = new Browser();
    expect((await b.post('/api/hacked-companies', { company: 'password: Hunter22!x' })).status).toBe(422);
    expect((await b.post('/api/hacked-companies', { company: 'x'.repeat(61) })).status).toBe(422);
    expect((await b.post('/api/hacked-companies', { company: 'x' })).status).toBe(422);
    let last = 0;
    for (let i = 0; i < 120 && last !== 429; i += 1) last = (await b.post('/api/hacked-companies', { company: 'adobe' })).status;
    expect(last).toBe(429);
  });

  it('only reads the whole list when something’s been added to it', async () => {
    expect(await refreshList(env)).toBe('new');
    asked.length = 0;
    expect(await refreshList(env)).toBe('same');
    expect(asked).toHaveLength(1);
    internet.hacked.push(hackedCompany('Brand New Shop', 'brand-new.example', '2026-11-01', ['Passwords']));
    expect(await refreshList(env)).toBe('new');
    expect(await titles('brand new')).toEqual(['Brand New Shop']);
  });
});

describe('when a company a business uses is hacked', () => {
  const setUp = async () => {
    const boss = await founder();
    const save = async (input: Record<string, unknown>) => (await must(boss.browser.post(`${boss.at}/assets`, { criticality: 'essential', ...input }))).data.id as string;
    return { boss, save };
  };
  const tasks = async (boss: Awaited<ReturnType<typeof founder>>) => (await boss.workspace()).tasks.filter((t) => t.ruleKey?.endsWith(':hacked') && t.status === 'open');
  const tomorrow = () => Date.now() + DAY;

  it('makes a task and tells the people who run it, without naming the company in the email', async () => {
    const { boss, save } = await setUp();
    const viewer = await join(boss, 'viewer');
    const id = await save({ name: 'Our code', category: 'code', serviceId: 'github' });
    await save({ name: 'Something else', category: 'code', serviceId: 'gitlab' });
    await refreshList(env);
    expect(await tasks(boss)).toEqual([]);

    internet.hacked.push(hackedCompany('GitHub', 'github.com', '2026-11-20', ['Email addresses', 'Passwords']));
    expect(await refreshList(env)).toBe('new');
    inbox.length = 0;
    await everyMorning(env, tomorrow());
    const [task, ...rest] = await tasks(boss);
    expect(rest).toEqual([]);
    expect(task).toMatchObject({ title: 'Act on the break-in at GitHub', assetId: id, area: 'credentials', priority: 97 });
    expect(task!.why).toBe('GitHub (github.com) was hacked in or around November 2026. What was taken: passwords and email addresses.');
    const mail = emailsTo(boss.browser.email).find((m) => m.subject.includes('needs attention'))!;
    expect(mail.subject).toBe('Something in your security plan needs attention');
    expect(mail.text).not.toMatch(/github/i);
    expect(emailsTo(viewer.email)).toEqual([]);
    expect(JSON.stringify((await must(boss.browser.get(`${boss.at}/notifications`))).data)).toContain('Act on the break-in at GitHub');

    await must(boss.browser.post(`${boss.at}/tasks/${task!.id}/done`, {}));
    expect(await tasks(boss)).toEqual([]);
    expect((await boss.workspace()).assets.find((a) => a.id === id)!.hacked).toBeNull();
    // It's the same news, so it doesn't come back.
    await refreshList(env);
    await everyMorning(env, tomorrow() + DAY);
    expect(await tasks(boss)).toEqual([]);
  });

  it('asks, when all it has to go by is a name somebody typed', async () => {
    const { boss, save } = await setUp();
    await save({ name: ' larkrise SMS ', category: 'external' });
    await save({ name: 'Larkrise SMS backup', category: 'external' });
    await refreshList(env);
    internet.hacked.push(hackedCompany('Larkrise SMS', 'larkrise-sms.example', '2026-11-20', ['Phone numbers']));
    await refreshList(env);
    const found = await tasks(boss);
    expect(found.map((t) => t.title)).toEqual(['Check whether larkrise SMS is with the company that was hacked']);
    expect(found[0]!.steps[0]).toBe('Look at larkrise-sms.example. If that isn’t the company you use, there’s nothing to do. Mark this as done.');
  });

  it('knows a company by its web address, not by a name it shares', async () => {
    const { boss, save } = await setUp();
    await save({ name: 'Bolt', category: 'builder', serviceId: 'bolt' });
    await refreshList(env);
    internet.hacked.push(hackedCompany('Bolt', 'bolt.cd', '2026-11-20', ['Passwords']), hackedCompany('GitHub Fans', '', '2026-11-20', ['Passwords']));
    await refreshList(env);
    expect(await tasks(boss)).toEqual([]);
  });

  it('shows nothing extra to somebody who’s only here to help', async () => {
    const { boss, save } = await setUp();
    const helper = await join(boss, 'contributor');
    const id = await save({ name: 'Our shop', category: 'payments', serviceId: 'paypal', twoStep: 'off' });
    await refreshList(env);
    internet.hacked.push(hackedCompany('PayPal', 'paypal.com', '2026-11-20', ['Passwords']));
    await refreshList(env);
    const ws = await boss.workspace();
    const other = ws.tasks.find((t) => t.ruleKey === `asset:${id}:two-step`)!;
    await must(boss.browser.post(`${boss.at}/tasks/${other.id}/assign`, { assigneeId: ws.members.find((m) => m.email === helper.email)!.userId }));
    const { data } = await must(helper.get(`${boss.at}/workspace`));
    expect(data.assets).toHaveLength(1);
    expect(data.assets[0].hacked).toBeNull();
    expect(JSON.stringify(data)).not.toContain('break-in');
  });
});
