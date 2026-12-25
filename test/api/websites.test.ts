import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workspace } from '../../src/shared/model.ts';
import { newVisitor, seenAs } from '../../src/shared/watch/inputs.ts';
import { STEP_IDS, type SiteProblem, type StepId } from '../../src/shared/watch/types.ts';
import { answer, type Asked, FAKE, type Internet, type Page, pretendInternet, toResponse } from '../internet.ts';
import { Browser, type Founder, founder, join, must, rows } from './world.ts';

let internet: Internet;
let asked: Asked[];
beforeEach(() => {
  internet = pretendInternet();
  asked = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    return toResponse(answer(internet, { url: new URL(input), method, headers: new Headers(init.headers), body: String(init.body ?? '') }, asked), method);
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const RECORD = 'TXT _founder-security.example.com';
const add = async (who: Founder, address = 'example.com', more: object = {}) => {
  const { data } = await must(who.browser.post(`${who.at}/websites`, { address, ...more }));
  return { id: data.id as string, ws: data.workspace as Workspace, site: (data.workspace as Workspace).websites.find((w) => w.id === data.id)! };
};
const check = async (who: Founder, id: string, step: StepId) => (await must(who.browser.post(`${who.at}/websites/${id}/check`, { step }))).data.workspace as Workspace;
/** Adds a website, puts its code up, and looks at everything. */
const everything = async (who: Founder) => {
  const { id, site } = await add(who);
  internet.names[RECORD] = [`founder-security=${site.code}`];
  await must(who.browser.post(`${who.at}/websites/${id}/proof`, {}));
  let ws!: Workspace;
  for (const step of STEP_IDS) ws = await check(who, id, step);
  return { id, ws, site: ws.websites[0]! };
};
const open = (ws: Workspace) => ws.problems.filter((p) => !p.fixedAt && !p.acceptedAt);
const byRule = (ws: Workspace, rule: string, key?: string): SiteProblem | undefined => ws.problems.find((p) => p.rule === rule && (key === undefined || p.key === key));

describe('adding a website', () => {
  it('looks at the address book at once, and keeps what it saw', async () => {
    const who = await founder();
    const { site, ws } = await add(who, 'https://www.Example.com/about?x=1');
    expect(site).toMatchObject({ host: 'example.com', domain: 'example.com', borrowed: false, proof: null, watch: true, facts: { nameservers: ['dns1.registrar-servers.com', 'dns2.registrar-servers.com'], mail: ['smtp.google.com'] } });
    expect(Object.keys(site.steps)).toEqual(['records']);
    expect(site.found.length).toBeGreaterThan(3);
    expect(byRule(ws, 'domain-expiry')).toMatchObject({ websiteId: site.id, fixedAt: null, acceptedAt: null });
    // The browser has no use for these.
    for (const kept of ['known', 'leads', 'dueAt', 'emailedAt', 'businessId']) expect(site).not.toHaveProperty(kept);
    expect(await rows(`select action, subject from audit_log where business_id = ? and action like 'website%'`, who.bid)).toEqual([{ action: 'website.add', subject: 'example.com' }]);
  });
  it('turns away typing mistakes, repeats, our own address and things that aren’t websites', async () => {
    const who = await founder();
    expect(await who.browser.post(`${who.at}/websites`, { address: 'exmaple.com' })).toMatchObject({ status: 422, data: { error: { code: 'nothing_there' } } });
    expect((await who.browser.post(`${who.at}/websites`, { address: 'localhost' })).status).toBe(422);
    expect((await who.browser.post(`${who.at}/websites`, { address: '10.0.0.1' })).status).toBe(422);
    expect(await rows('select id from websites where business_id = ?', who.bid)).toEqual([]);
    await add(who);
    expect(await who.browser.post(`${who.at}/websites`, { address: 'www.example.com' })).toMatchObject({ status: 409, data: { error: { code: 'already_there' } } });
  });
  it('covers one website on the free plan and five on the others, even when two are added at once', async () => {
    const free = await founder({ plan: 'free' });
    const both = await Promise.all(['example.com', 'example.org'].map((address) => free.browser.post(`${free.at}/websites`, { address })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 403]);
    expect(both.find((r) => r.status === 403)!.data.error).toMatchObject({ code: 'plan_limit', message: 'The free plan covers one website. Founder Essentials covers 5.' });
    const paid = await founder();
    for (const address of ['example.com', 'example.org', 'app.example.com', 'staging.example.com', 'admin.example.com']) await add(paid, address);
    expect((await paid.browser.post(`${paid.at}/websites`, { address: 'blog.example.com' })).status).toBe(403);
  });
  it('knows a website that was proved in the free check, by the word that browser brings', async () => {
    const visitor = newVisitor();
    const { code } = (await must(new Browser().post('/api/website-check', { address: 'example.com', step: 'records', visitor }))).data;
    internet.names[RECORD] = [`founder-security=${code}`];
    const who = await founder();
    const { id, site } = await add(who, 'example.com', { visitor });
    expect(site.code).toBe(code);
    expect((await must(who.browser.post(`${who.at}/websites/${id}/proof`, {}))).data.workspace.websites[0]).toMatchObject({ proof: 'dns', provedAt: expect.any(String) });
  });
});

describe('a code that already belongs to an account', () => {
  it('stops working in the free check, so nobody who’s left can carry on looking', async () => {
    const [stranger, visitor] = [new Browser(), newVisitor()];
    const free = (step: StepId) => stranger.post('/api/website-check', { address: 'example.com', step, visitor });
    internet.names[RECORD] = [`founder-security=${(await must(free('records'))).data.code}`];
    await must(free('doors'));
    const who = await founder();
    const { id } = await add(who, 'example.com', { visitor });
    asked = [];
    for (const reply of [await free('doors'), await free('data'), await stranger.post('/api/website-check/proof', { address: 'example.com', visitor })]) expect(reply).toMatchObject({ status: 403, data: { error: { code: 'in_an_account' } } });
    expect(asked).toEqual([]);
    // Anybody can still see what any visitor sees.
    await must(free('front'));
    await must(who.browser.del(`${who.at}/websites/${id}`));
    await must(free('doors'));
  });
  it('can’t be taken to another one by whoever put it up', async () => {
    const visitor = newVisitor();
    const { code } = (await must(new Browser().post('/api/website-check', { address: 'example.com', step: 'records', visitor }))).data;
    internet.names[RECORD] = [`founder-security=${code}`];
    const [who, left] = [await founder(), await founder()];
    expect((await add(who, 'example.com', { visitor })).site.code).toBe(code);
    const { id, site } = await add(left, 'example.com', { visitor });
    expect(site.code).not.toBe(code);
    expect(await left.browser.post(`${left.at}/websites/${id}/proof`, {})).toMatchObject({ status: 422, data: { error: { fields: { clue: 'other_code' } } } });
  });
});

describe('looking behind the front page', () => {
  it('waits for the code, says why it can’t see it, and covers other addresses on the same domain', async () => {
    const who = await founder();
    const { id, site } = await add(who);
    expect(await who.browser.post(`${who.at}/websites/${id}/check`, { step: 'doors' })).toMatchObject({ status: 403, data: { error: { code: 'not_proved' } } });
    expect(await who.browser.post(`${who.at}/websites/${id}/proof`, {})).toMatchObject({ status: 422, data: { error: { code: 'no_code', fields: { clue: 'nothing' } } } });
    internet.names[RECORD] = [`founder-security=${site.code}`];
    await must(who.browser.post(`${who.at}/websites/${id}/proof`, {}));
    const app = await add(who, 'app.example.com');
    expect(app.site.code).not.toBe(site.code);
    expect((await must(who.browser.post(`${who.at}/websites/${app.id}/proof`, {}))).data.workspace.websites.map((w: { proof: string }) => w.proof)).toEqual(['dns', 'dns']);
  });
  it('covers the whole domain once the record is there, when a line on one address came first', async () => {
    const who = await founder();
    const { id, site } = await add(who, 'app.example.com');
    const page = internet.pages['app.example.com/'] as Page;
    page.body = page.body!.replace('</head>', `<meta name="founder-security" content="${site.code}"></head>`);
    expect((await must(who.browser.post(`${who.at}/websites/${id}/proof`, {}))).data.workspace.websites[0].proof).toBe('page');
    expect((await check(who, id, 'addresses')).websites[0]!.steps.addresses).toMatchObject({ outcome: 'couldnt', notes: [expect.stringContaining('only covers this address')] });
    expect((await must(who.browser.post(`${who.at}/websites/${id}/proof`, {}))).data.workspace.websites[0].proof).toBe('page');
    internet.names[RECORD] = [`founder-security=${site.code}`];
    expect((await must(who.browser.post(`${who.at}/websites/${id}/proof`, {}))).data.workspace.websites[0].proof).toBe('dns');
    expect((await check(who, id, 'addresses')).websites[0]!.addresses.length).toBeGreaterThan(3);
  });
  it('says when the website’s own file asks us to stay away', async () => {
    const who = await founder();
    const { id, site } = await add(who, 'private.example.edu');
    expect(await who.browser.post(`${who.at}/websites/${id}/proof`, {})).toMatchObject({ status: 422, data: { error: { message: expect.stringContaining('robots.txt'), fields: { clue: 'keep_out' } } } });
    internet.names['TXT _founder-security.example.edu'] = [`founder-security=${site.code}`];
    await must(who.browser.post(`${who.at}/websites/${id}/proof`, {}));
    // Being turned away isn't the same as the code having gone.
    expect((await check(who, id, 'doors')).websites[0]).toMatchObject({ proof: 'dns', steps: { doors: { outcome: 'couldnt', notes: [expect.stringContaining('stay away')] } } });
  });
  it('doesn’t take another business’s code', async () => {
    const [one, two] = [await founder(), await founder()];
    internet.names[RECORD] = [`founder-security=${(await add(one)).site.code}`];
    const { id } = await add(two);
    expect(await two.browser.post(`${two.at}/websites/${id}/proof`, {})).toMatchObject({ status: 422, data: { error: { fields: { clue: 'other_code' } } } });
  });
  it('finds everything, and never keeps a secret it came across', async () => {
    const who = await founder();
    const { id, ws, site } = await everything(who);
    expect(Object.keys(site.steps).sort()).toEqual([...STEP_IDS].sort());
    expect(open(ws).length).toBe(35);
    expect(site.addresses).toHaveLength(6);
    expect(site.found.length).toBe(9);
    const kept = JSON.stringify([await rows('select * from websites'), await rows('select * from site_problems'), await rows('select * from tasks where business_id = ?', who.bid), await rows('select * from audit_log where business_id = ?', who.bid)]);
    for (const secret of [FAKE.stripe.slice(8, 40), FAKE.openai.slice(8, 40), FAKE.service, FAKE.anon, 'hunter22']) expect(kept).not.toContain(secret);
    expect(await rows('select leads from websites where id = ?', id)).toEqual([{ leads: null }]);
    // Seven looks, and one line about them.
    expect(await rows(`select actor from audit_log where business_id = ? and action = 'website.check'`, who.bid)).toHaveLength(1);
  });
  it('stops when the code’s been taken away, and carries on when the internet was only slow', async () => {
    const who = await founder();
    const { id, ws } = await everything(who);
    const usual = fetch;
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => (/_founder-security/.test(input) ? new Response('', { status: 503 }) : usual(input, init)));
    const slow = (await check(who, id, 'doors')).websites[0]!;
    expect(slow).toMatchObject({ proof: 'dns', steps: { doors: { outcome: 'couldnt', notes: [expect.stringContaining('couldn’t read your domain’s records')] } } });
    vi.stubGlobal('fetch', usual);
    delete internet.names[RECORD];
    const gone = await check(who, id, 'doors');
    expect(gone.websites[0]).toMatchObject({ proof: null, provedAt: null });
    expect(gone.problems).toHaveLength(ws.problems.length);
    expect((await who.browser.post(`${who.at}/websites/${id}/check`, { step: 'doors' })).status).toBe(403);
  });
});

describe('what it found', () => {
  it('becomes jobs on the action plan, and they tick themselves off', async () => {
    const who = await founder();
    const { id, ws } = await everything(who);
    const env = byRule(ws, 'open-file', '/.env')!;
    const job = ws.tasks.find((t) => t.ruleKey === `problem:${env.id}`)!;
    expect(job).toMatchObject({ status: 'open', kind: 'rule', link: `/app/websites/${id}#${env.id}` });
    expect(job.why).toContain('example.com');
    expect(ws.tasks.filter((t) => t.ruleKey?.startsWith('problem:'))).toHaveLength(open(ws).filter((p) => p.severity !== 'low').length);
    for (const move of ['done', 'dismiss']) expect(await who.browser.post(`${who.at}/tasks/${job.id}/${move}`, { note: 'I did it' })).toMatchObject({ status: 409, data: { error: { code: 'finish_elsewhere' } } });

    delete internet.pages['example.com/.env'];
    const after = await check(who, id, 'doors');
    expect(byRule(after, 'open-file', '/.env')).toMatchObject({ id: env.id, fixedAt: expect.any(String) });
    expect(after.tasks.find((t) => t.id === job.id)).toMatchObject({ status: 'done' });
  });
  it('starts again as new when it comes back', async () => {
    const who = await founder();
    const { id, ws } = await everything(who);
    const page = internet.pages['example.com/.env']!;
    delete internet.pages['example.com/.env'];
    await check(who, id, 'doors');
    internet.pages['example.com/.env'] = page;
    const back = byRule(await check(who, id, 'doors'), 'open-file', '/.env')!;
    expect(back).toMatchObject({ id: byRule(ws, 'open-file', '/.env')!.id, fixedAt: null });
    expect(back.firstSeenAt > byRule(ws, 'open-file', '/.env')!.firstSeenAt).toBe(true);
  });
  it('isn’t called put right when we couldn’t look', async () => {
    const who = await founder();
    const { id, ws } = await everything(who);
    for (const key of Object.keys(internet.pages)) if (/^(http:\/\/)?example\.com\//.test(key)) delete internet.pages[key];
    const after = await check(who, id, 'front');
    expect(byRule(after, 'site-down')).toMatchObject({ fixedAt: null });
    expect(byRule(after, 'no-hsts')?.fixedAt ?? null).toBeNull();
    expect(byRule(after, 'open-file', '/.env')!.fixedAt).toBeNull();
    expect(after.problems.length).toBeGreaterThanOrEqual(ws.problems.length);
  });
  it('is one job when two websites share a domain', async () => {
    const who = await founder();
    await add(who);
    const { ws } = await add(who, 'app.example.com');
    expect(ws.problems.filter((p) => p.rule === 'no-dmarc')).toHaveLength(2);
    expect(ws.tasks.filter((t) => ws.problems.some((p) => p.rule === 'no-dmarc' && t.ruleKey === `problem:${p.id}`))).toHaveLength(1);
  });
});

describe('leaving something as it is', () => {
  it('needs a reason, is written down, and can be undone', async () => {
    const who = await founder();
    const { id, ws } = await everything(who);
    const p = byRule(ws, 'open-file', '/.env')!;
    const leave = (note: string, seen = seenAs(p)) => who.browser.post(`${who.at}/problems/${p.id}/leave`, { note, seen });
    expect(await leave('')).toMatchObject({ status: 422, data: { error: { fields: { note: expect.any(String) } } } });
    expect((await leave('It’s a made-up file', seenAs({ ...p, place: 'somewhere else' }))).status).toBe(409);
    expect((await leave('It’s a made-up file', seenAs({ ...p, severity: 'low' }))).status).toBe(409);
    const left = (await must(leave('It’s a made-up file'))).data.workspace as Workspace;
    expect(byRule(left, 'open-file', '/.env')).toMatchObject({ fixedAt: null, acceptedAt: expect.any(String), acceptedNote: 'It’s a made-up file' });
    expect(left.tasks.find((t) => t.ruleKey === `problem:${p.id}`)).toMatchObject({ status: 'done', closedNote: 'Left as it is: It’s a made-up file' });
    expect((await leave('Twice')).status).toBe(409);
    // Seeing it again doesn't undo what they decided.
    expect(byRule(await check(who, id, 'doors'), 'open-file', '/.env')!.acceptedAt).not.toBeNull();
    const back = (await must(who.browser.post(`${who.at}/problems/${p.id}/reopen`, {}))).data.workspace as Workspace;
    expect(byRule(back, 'open-file', '/.env')).toMatchObject({ acceptedAt: null, acceptedNote: '' });
    expect(back.tasks.some((t) => t.ruleKey === `problem:${p.id}` && t.status === 'open')).toBe(true);
  });
  it('works for something in a file that’s named after a long random code, which looks like a key', async () => {
    const who = await founder();
    const home = internet.pages['example.com/'] as Page;
    internet.pages['example.com/'] = { ...home, body: home.body!.replaceAll('index-abc123.js', 'index-DfK3x9A8sLk2.js') };
    internet.pages['example.com/assets/index-DfK3x9A8sLk2.js'] = internet.pages['example.com/assets/index-abc123.js']!;
    const { ws } = await everything(who);
    const p = ws.problems.find((x) => x.place.includes('DfK3x9A8sLk2'))!;
    await must(who.browser.post(`${who.at}/problems/${p.id}/leave`, { note: 'That key is meant to be public', seen: seenAs(p) }));
  });
  it('remembers a change they made themselves, and still notices the next one', async () => {
    const who = await founder();
    const { id } = await add(who);
    internet.names['NS example.com'] = ['ns1.new-company.example.'];
    const moved = byRule(await check(who, id, 'records'), 'nameservers-changed')!;
    expect(moved).toMatchObject({ severity: 'high', place: expect.stringContaining('new-company') });
    const ws = (await must(who.browser.post(`${who.at}/problems/${moved.id}/leave`, { seen: seenAs(moved) }))).data.workspace as Workspace;
    expect(byRule(ws, 'nameservers-changed')).toMatchObject({ fixedAt: expect.any(String), acceptedAt: expect.any(String) });
    expect(open(await check(who, id, 'records')).some((p) => p.rule === 'nameservers-changed')).toBe(false);
    internet.names['NS example.com'] = ['ns1.somebody-else.example.'];
    expect(byRule(await check(who, id, 'records'), 'nameservers-changed')).toMatchObject({ fixedAt: null, acceptedAt: null, more: [expect.stringContaining('new-company')] });
  });
  it('notices when a website starts sending people somewhere else', async () => {
    const who = await founder();
    const { id } = await add(who, 'example.org');
    expect(byRule(await check(who, id, 'front'), 'sent-away')).toBeUndefined();
    for (const key of ['example.org/', 'www.example.org/']) internet.pages[key] = { status: 302, headers: { location: 'https://casino.example.net/' } };
    const away = byRule(await check(who, id, 'front'), 'sent-away')!;
    expect(away).toMatchObject({ severity: 'critical', place: 'casino.example.net' });
    await must(who.browser.post(`${who.at}/problems/${away.id}/leave`, { seen: seenAs(away) }));
    expect(byRule(await check(who, id, 'front'), 'sent-away')!.fixedAt).not.toBeNull();
  });
});

describe('looking after the list', () => {
  it('takes away a website, what was found on it, and the jobs about it', async () => {
    const who = await founder();
    const { id } = await everything(who);
    const ws = (await must(who.browser.del(`${who.at}/websites/${id}`))).data.workspace as Workspace;
    expect(ws.websites).toEqual([]);
    expect(ws.problems).toEqual([]);
    expect(ws.tasks.filter((t) => t.ruleKey?.startsWith('problem:'))).toEqual([]);
    expect(await rows('select id from site_problems where business_id = ?', who.bid)).toEqual([]);
  });
  it('switches the daily look off and on', async () => {
    const who = await founder();
    const { id } = await add(who);
    expect((await must(who.browser.patch(`${who.at}/websites/${id}`, { watch: false }))).data.workspace.websites[0].watch).toBe(false);
    expect((await must(who.browser.patch(`${who.at}/websites/${id}`, { watch: true }))).data.workspace.websites[0].watch).toBe(true);
    expect((await rows<{ action: string }>(`select action from audit_log where business_id = ? order by rowid`, who.bid)).map((r) => r.action)).toEqual(expect.arrayContaining(['website.unwatch', 'website.watch']));
  });
  it('is for people who run the business', async () => {
    const who = await founder();
    const { id, ws } = await everything(who);
    const [viewer, helper] = [await join(who, 'viewer'), await join(who, 'contributor')];
    for (const b of [viewer, helper]) expect((await b.post(`${who.at}/websites/${id}/check`, { step: 'records' })).status).toBe(403);
    expect((await must(viewer.get(`${who.at}/workspace`))).data.websites).toHaveLength(1);
    expect((await must(helper.get(`${who.at}/workspace`))).data).toMatchObject({ websites: [], problems: [] });
    // Somebody given one of the jobs sees that job in full, and nothing else we found.
    const job = ws.tasks.find((t) => t.ruleKey === `problem:${byRule(ws, 'open-file', '/.env')!.id}`)!;
    await must(who.browser.post(`${who.at}/tasks/${job.id}/assign`, { assigneeId: (await must(helper.get('/api/me'))).data.user.id }));
    const theirs = (await must(helper.get(`${who.at}/workspace`))).data;
    expect(theirs.tasks).toHaveLength(1);
    expect(theirs.tasks[0]).toMatchObject({ title: job.title, steps: job.steps });
    expect(theirs).toMatchObject({ websites: [], problems: [] });
  });
  it('is in the copy of their records that people can download', async () => {
    const who = await founder();
    await add(who);
    const copy = JSON.stringify((await must(who.browser.get(`${who.at}/export`))).data);
    expect(copy).toContain('example.com');
    expect(copy).toContain('domain-expiry');
    expect(copy).not.toContain('"leads"');
  });
});
