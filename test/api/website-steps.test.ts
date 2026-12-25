import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wordsFor } from '../../src/shared/watch/rules.ts';
import type { StepId, StepResult } from '../../src/shared/watch/types.ts';
import type { AppEnv } from '../../src/worker/env.ts';
import { Outside } from '../../src/worker/watch/outside.ts';
import { proofCode } from '../../src/worker/watch/proof.ts';
import { type Ran, runStep } from '../../src/worker/watch/run.ts';
import { answer, type Asked, FAKE, type Internet, pretendInternet, PROJECT, toResponse } from '../internet.ts';
import { quickest } from '../quickest.ts';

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

const CODE = 'fs-0123456789abcdef0123';
const prove = (domain: string) => { internet.names[`TXT _founder-security.${domain}`] = [`founder-security=${CODE}`]; };
const run = (host: string, step: StepId, more: Partial<Parameters<typeof runStep>[1]> = {}): Promise<Ran> => runStep(env as AppEnv, { host, step, code: CODE, salt: 'test', ...more });
async function look(host: string, step: StepId, more: Partial<Parameters<typeof runStep>[1]> = {}): Promise<StepResult> {
  const ran = await run(host, step, more);
  if ('refused' in ran) throw new Error(ran.refused);
  return ran.result;
}
const rules = (r: StepResult) => r.problems.map((p) => p.rule).toSorted();
const find = (r: StepResult, rule: string, key = '') => r.problems.find((p) => p.rule === rule && (!key || p.key === key));

describe('the public records', () => {
  it('says when a domain is about to run out, and what anyone could do with its email', async () => {
    const r = await look('example.com', 'records');
    expect(rules(r)).toEqual(['domain-expiry', 'domain-unlocked', 'no-dmarc', 'spf-open']);
    expect(find(r, 'domain-expiry')).toMatchObject({ severity: 'high', more: ['Namecheap', 'soon'] });
    expect(r.facts).toMatchObject({ registrar: 'Namecheap', nameservers: ['dns1.registrar-servers.com', 'dns2.registrar-servers.com'], mail: ['smtp.google.com'] });
    expect(r.found.map((f) => f.name)).toEqual(expect.arrayContaining(['Namecheap', 'Google Workspace', 'Stripe', 'Resend']));
  });
  it('names the domain when it’s the domain’s email that can be faked, and not www', async () => {
    internet.names['A www.example.com'] = ['203.0.114.9'];
    const fake = find(await look('www.example.com', 'records'), 'no-dmarc')!;
    expect(wordsFor(fake, 'www.example.com').title).toBe('Anyone can send email that looks like it’s from example.com');
  });
  it('finds nothing wrong when nothing is', async () => {
    const r = await look('example.org', 'records');
    expect(r).toMatchObject({ outcome: 'done', problems: [], notes: [] });
    expect(r.checked).toEqual(expect.arrayContaining(['domain-expiry', 'no-dmarc', 'spf-open', 'mail-dead', 'no-address']));
  });
  it('notices when somebody else starts running the records or the email', async () => {
    const r = await look('example.org', 'records', { before: { nameservers: ['old.ns.cloudflare.com'], mail: ['smtp.google.com'] } });
    expect(rules(r)).toEqual(['nameservers-changed']);
    expect(find(r, 'nameservers-changed')).toMatchObject({ place: 'ada.ns.cloudflare.com, bob.ns.cloudflare.com', more: ['old.ns.cloudflare.com'] });
  });
  it('says when the email can’t arrive, and when the name leads nowhere', async () => {
    internet.names['MX example.org'] = ['1 mail.gone.example.edu.'];
    delete internet.names['A example.org'];
    expect(rules(await look('example.org', 'records'))).toEqual(['mail-dead', 'no-address']);
  });
  it('doesn’t ask about records that belong to the company that lent the address', async () => {
    const r = await look('tidy-tiger.lovable.app', 'records');
    expect(rules(r)).toEqual(['borrowed-address']);
    expect(asked.some((a) => a.url.includes('rdap') || a.url.includes('_dmarc'))).toBe(false);
  });
  it('doesn’t call something fixed when it couldn’t look', async () => {
    internet.pages['rdap.publicinterestregistry.org/rdap/domain/example.org'] = { status: 500 };
    const r = await look('example.org', 'records');
    expect(r.outcome).toBe('partly');
    expect(r.checked).not.toContain('domain-expiry');
  });
  it('copes with a registry that answers in a shape of its own', async () => {
    const at = 'rdap.publicinterestregistry.org/rdap/domain/example.org';
    for (const odd of [[], 'words', 7, null, {}, { status: 'active', events: { expiration: '2027-01-01' }, entities: 'nobody' }, { status: [null, 7], events: [null, { eventAction: 'expiration', eventDate: 20270101 }], entities: [null, { roles: 'registrar' }, { roles: ['registrar'], vcardArray: ['vcard', { fn: 'Someone' }] }] }]) {
      internet.pages[at] = { type: 'application/rdap+json', body: JSON.stringify(odd) };
      expect((await look('example.org', 'records')).outcome, JSON.stringify(odd)).toBe('partly');
    }
  });
  it('puts a long text record back together, and isn’t slowed down by one made to do that', async () => {
    const usual = fetch;
    const policy = (data: string) => vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => (input.includes('name=_dmarc.example.org') ? Response.json({ Status: 0, Answer: [{ type: 16, data }] }) : usual(input, init)));
    policy('"v=DMARC1; p=rej" "ect; pct=\\"100\\""');
    expect((await look('example.org', 'records')).problems).toEqual([]);
    // Just short enough to be read in full, once each mark in it has been written out safely.
    policy(`"${'x\\"\\'.repeat(9000)}`);
    expect(await quickest(async () => expect((await look('example.org', 'records')).notes).toEqual([]), 80)).toBeLessThan(80);
  });
});

describe('the home page', () => {
  it('finds what was never finished and what is out of date', async () => {
    const r = await look('example.com', 'front');
    expect(rules(r)).toEqual(['hidden-from-search', 'http-open', 'local-links', 'missing-protections', 'mixed-content', 'old-php', 'old-wordpress', 'placeholder', 'weak-cookies']);
    expect(find(r, 'weak-cookies')?.more).toEqual(['session_id']);
    expect(find(r, 'old-wordpress')).toMatchObject({ place: '6.4.2', more: ['6.4.15'] });
    expect(r.found.map((f) => f.name)).toEqual(expect.arrayContaining(['WordPress', 'Stripe', 'Instagram']));
  });
  it('doesn’t mistake the version of something that comes with WordPress for its own', async () => {
    const page = internet.pages['repairs.example.edu/'] as { body: string };
    const before = page.body;
    const wears = async (files: string) => { page.body = before.replace('</head>', `${files}</head>`); return find(await look('repairs.example.edu', 'front'), 'old-wordpress')?.place; };
    const jquery = '<script src="/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script><link rel="stylesheet" href="/wp-includes/js/mediaelement/mediaelementplayer-legacy.min.css?ver=4.2.17">';
    expect(await wears(jquery)).toBeUndefined();
    expect(await wears(`${jquery}<link rel="stylesheet" href="https://repairs.example.edu/wp-includes/css/dist/block-library/style.min.css?ver=6.4.2">`)).toBe('6.4.2');
    expect(await wears(`${jquery}<script>window._wpemojiSettings={"source":{"concatemoji":"https:\\/\\/repairs.example.edu\\/wp-includes\\/js\\/wp-emoji-release.min.js?ver=6.4.2"}}</script>`)).toBe('6.4.2');
  });
  it('finds nothing wrong when nothing is, following it to www', async () => {
    expect(await look('example.org', 'front')).toMatchObject({ outcome: 'done', problems: [], notes: [] });
  });
  it('tells a website that’s down from one that’s unprotected, and from one whose certificate has run out', async () => {
    expect(rules(await look('down.example.edu', 'front'))).toEqual(['site-down']);
    // A name that leads nowhere is one problem, and the check on the domain has it.
    const nowhere = await look('nobody-has-this.example.edu', 'front');
    expect([rules(nowhere), nowhere.outcome, nowhere.checked]).toEqual([[], 'couldnt', []]);
    expect(rules(await look('nobody-has-this.example.edu', 'records'))).toContain('no-address');
    expect(rules(await look('plain.example.edu', 'front'))).toContain('no-https');
    expect(rules(await look('expired.example.edu', 'front'))).toContain('bad-certificate');
  });
  it('says so when it’s turned away, instead of saying all is well', async () => {
    expect(await look('guarded.example.edu', 'front')).toMatchObject({ outcome: 'couldnt', problems: [] });
  });
  it('stays away from a website that asks it to, whoever proves it’s theirs', async () => {
    const seen = () => asked.filter((a) => new URL(a.url).hostname === 'private.example.edu').map((a) => new URL(a.url).pathname);
    expect(await look('private.example.edu', 'front')).toMatchObject({ outcome: 'couldnt', problems: [], checked: [], notes: [expect.stringContaining('stay away')] });
    // Without a record, the code could only be on the website itself, so there's nowhere left to look.
    expect(await run('private.example.edu', 'doors')).toEqual({ refused: 'not_proved', clue: 'keep_out', gone: false });
    prove('example.edu');
    const leads = { supabase: { host: `${PROJECT}.supabase.co`, key: FAKE.anon, tables: ['profiles'] }, firebase: null, whole: true };
    for (const step of ['doors', 'scripts', 'data', 'addresses', 'links'] as const) expect(await look('private.example.edu', step, { leads }), step).toMatchObject({ outcome: 'couldnt', problems: [], checked: [] });
    expect(new Set(seen())).toEqual(new Set(['/robots.txt']));
    expect(asked.some((a) => /supabase|certspotter/.test(a.url))).toBe(false);
  });
  it('finds a website that only answers with www. in front', async () => {
    internet.names['A www.repairs.example.edu'] = ['203.0.114.60'];
    delete internet.names['A repairs.example.edu'];
    const page = internet.pages['repairs.example.edu/'] as { body: string };
    delete internet.pages['http://repairs.example.edu/'];
    for (const at of Object.keys(internet.pages)) if (at.startsWith('repairs.example.edu/')) { internet.pages[`www.${at}`] = internet.pages[at]!; delete internet.pages[at]; }
    page.body = page.body.replace('</head>', `<meta name="founder-security" content="${CODE}"></head>`);
    expect((await look('repairs.example.edu', 'front')).outcome).toBe('done');
    expect(find(await look('repairs.example.edu', 'doors'), 'open-file', '/.env')).toBeTruthy();
  });
  it('opens a website kept at WordPress.com, whose numbers look a little like private ones', async () => {
    internet.names['A repairs.example.edu'] = ['192.0.78.24', '192.0.78.25'];
    expect((await look('repairs.example.edu', 'front')).outcome).toBe('done');
  });
  it('leaves out the part of an address that can have a key in it', async () => {
    const page = internet.pages['example.com/'] as { body: string };
    page.body = page.body.replace('http://cdn.example.com/old.js', 'http://cdn.example.com/old.js?key=letmein').replace('http://localhost:3000/pricing', 'http://localhost:3000/pricing?token=letmein#letmein');
    const r = await look('example.com', 'front');
    expect(find(r, 'mixed-content')?.more).toEqual(['http://cdn.example.com/old.js']);
    expect(find(r, 'local-links')?.more).toEqual(['http://localhost:3000/pricing']);
    expect(JSON.stringify(r)).not.toContain('letmein');
  });
  it('doesn’t follow somebody to a different website', async () => {
    const r = await look('example.net', 'front');
    expect(r.facts.movedTo).toBe('example.org');
    expect(asked.some((a) => a.url.includes('example.org'))).toBe(false);
  });
  it('never opens an address inside a private network', async () => {
    const r = await look('inside.example.edu', 'front');
    expect(r).toMatchObject({ outcome: 'couldnt', problems: [] });
    expect(asked.some((a) => a.url.includes('//inside.example.edu'))).toBe(false);
  });
});

describe('what needs proof', () => {
  it('does nothing at all without it', async () => {
    for (const step of ['doors', 'scripts', 'data', 'addresses', 'links'] as const) expect(await run('example.com', step)).toEqual({ refused: 'not_proved', clue: 'nothing', gone: true });
    expect(asked.some((a) => /\.env|supabase|certspotter/.test(a.url))).toBe(false);
  });
  it('takes the code from the domain’s records, a file or the top of the home page', async () => {
    prove('example.org');
    expect(await run('example.org', 'links')).toMatchObject({ proof: 'dns' });
    internet = pretendInternet();
    internet.pages['www.example.org/.well-known/founder-security.txt'] = { type: 'text/plain', body: `${CODE}\n` };
    internet.pages['example.org/.well-known/founder-security.txt'] = { status: 301, headers: { location: 'https://www.example.org/.well-known/founder-security.txt' } };
    expect(await run('example.org', 'links')).toMatchObject({ proof: 'page' });
    internet = pretendInternet();
    const page = internet.pages['www.example.org/'] as { body: string };
    page.body = page.body.replace('<title>', `<meta name="founder-security" content="${CODE}"><title>`);
    expect(await run('example.org', 'links')).toMatchObject({ proof: 'page' });
  });
  it('doesn’t take it from further down the page, where a visitor could have written it', async () => {
    const page = internet.pages['www.example.org/'] as { body: string };
    page.body = page.body.replace('<a href', `<meta name="founder-security" content="${CODE}"><a href`);
    expect(await run('example.org', 'links')).toEqual({ refused: 'not_proved', clue: 'too_low', gone: true });
  });
  it('doesn’t take it from something a visitor wrote that ends up near the top', async () => {
    const page = internet.pages['www.example.org/'] as { body: string };
    const line = `<meta name="founder-security" content="${CODE}">`;
    const before = page.body;
    for (const words of [`<title>Results for ${line}</title>`, `<script>window.reviews=['${line}']</script>`, `<!-- ${line} -->`]) {
      page.body = before.replace('<title>', `${words}<title>`);
      expect(await run('example.org', 'links'), words).toEqual({ refused: 'not_proved', clue: 'too_low', gone: true });
    }
    // This page doesn't say where its head stops, so the first thing that couldn't be in one is where it stops.
    page.body = `<title>Larkrise</title><p>Reviews</p>${line}`;
    expect(await run('example.org', 'links')).toEqual({ refused: 'not_proved', clue: 'too_low', gone: true });
    page.body = `<title>Larkrise</title><style>${'p{}'.repeat(40_000)}</style>${line}<p>Reviews</p>`;
    expect(await run('example.org', 'links')).toMatchObject({ proof: 'page' });
  });
  it('knows the difference between a code that’s gone and not being able to look', async () => {
    const usual = fetch;
    const broken = (match: RegExp) => vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => (match.test(input) ? new Response('', { status: 503 }) : usual(input, init)));
    broken(/_founder-security/);
    expect(await run('example.org', 'links')).toEqual({ refused: 'not_proved', clue: 'unread', gone: false });
    broken(/example\.org\/$/);
    expect(await run('example.org', 'links')).toMatchObject({ refused: 'not_proved', gone: false });
  });
  it('needs the whole domain to be proved before looking under it', async () => {
    internet.pages['staging.example.com/.well-known/founder-security.txt'] = { type: 'text/plain', body: CODE };
    expect(await run('staging.example.com', 'addresses')).toEqual({ refused: 'whole_domain' });
    expect(await run('staging.example.com', 'links')).toMatchObject({ proof: 'page' });
  });
  it('reads only the code that the line on a page covers, and says what it left', async () => {
    const page = internet.pages['staging.example.com/'] as { body: string };
    const line = `<meta name="founder-security" content="${CODE}">`;
    internet.names['A assets.example.com'] = ['203.0.114.61'];
    internet.pages['assets.example.com/main.js'] = { type: 'text/javascript', body: `const pay="${FAKE.stripe}";` };
    internet.pages['staging.example.com/own.js'] = { type: 'text/javascript', body: 'const own = 1;\n//# sourceMappingURL=https://assets.example.com/main.js.map' };
    internet.pages['assets.example.com/main.js.map'] = { type: 'application/json', body: '{"version":3}' };
    page.body = page.body.replace('</head>', '<script src="https://assets.example.com/main.js"></script><script src="/own.js"></script></head>');
    prove('example.com');
    expect(rules(await look('staging.example.com', 'scripts'))).toEqual(['key-in-code', 'source-maps']);
    delete internet.names['TXT _founder-security.example.com'];
    page.body = page.body.replace('</head>', `${line}</head>`);
    asked = [];
    const r = await look('staging.example.com', 'scripts');
    expect(r).toMatchObject({ outcome: 'partly', problems: [], notes: [expect.stringContaining('Some of your code is kept at assets.example.com')] });
    expect(r.checked).not.toContain('key-in-code');
    expect(asked.some((a) => a.url.includes('assets.example.com'))).toBe(false);
  });
  it('gives everybody a different code for the same website', async () => {
    const codes = await Promise.all([proofCode(env as AppEnv, 'example.com', 'a'), proofCode(env as AppEnv, 'example.com', 'b'), proofCode(env as AppEnv, 'example.org', 'a')]);
    expect(new Set(codes).size).toBe(3);
    expect(codes[0]).toMatch(/^fs-[0-9a-f]{20}$/);
  });
});

describe('files left open', () => {
  it('finds the ones that are really there', async () => {
    prove('example.com');
    const r = await look('example.com', 'doors');
    expect(r.problems.map((p) => p.place || p.rule).toSorted()).toEqual(['/.env', '/.git/HEAD', '/backup.sql', '/phpinfo.php', '/uploads/', 'no-security-txt']);
    expect(find(r, 'open-file', '/.env')).toMatchObject({ severity: 'critical', more: ['settings'] });
    expect(JSON.stringify(r)).not.toContain('hunter22');
  });
  it('isn’t fooled by a website that answers everything with its home page', async () => {
    prove('example.edu');
    expect(rules(await look('spa.example.edu', 'doors'))).toEqual(['no-security-txt']);
  });
  it('finds nothing on a tidy website', async () => {
    prove('example.org');
    expect(await look('example.org', 'doors')).toMatchObject({ outcome: 'done', problems: [] });
  });
});

describe('the code sent to visitors', () => {
  it('finds secret keys, practice payments, old code and where the data is', async () => {
    prove('example.com');
    const r = await look('example.com', 'scripts');
    expect(r.problems.filter((p) => p.rule === 'key-in-code').map((p) => p.more[0]).toSorted()).toEqual(['A Stripe secret key', 'A Supabase service key', 'An OpenAI key']);
    expect(rules(r)).toEqual(expect.arrayContaining(['check-key', 'old-code', 'source-maps', 'test-payments']));
    expect(find(r, 'old-code', 'next')).toMatchObject({ severity: 'critical', more: ['15.0.0', '15.0.5', '1'] });
    expect(find(r, 'old-code', 'jquery')).toMatchObject({ severity: 'low', more: ['1.12.4', '3.5.0', '2'] });
    expect(r.leads?.supabase).toEqual({ host: `${PROJECT}.supabase.co`, key: FAKE.anon, tables: ['profiles', 'products', 'orders', 'secrets_vault'] });
  });
  it('never hands back the key itself, and marks it differently for everybody', async () => {
    prove('example.com');
    const [one, two] = [await look('example.com', 'scripts', { salt: 'one' }), await look('example.com', 'scripts', { salt: 'two' })];
    for (const secret of [FAKE.stripe.slice(8, 40), FAKE.openai.slice(8, 40), FAKE.service]) expect(JSON.stringify(one)).not.toContain(secret);
    const marks = (r: StepResult) => r.problems.filter((p) => p.rule === 'key-in-code').map((p) => p.key);
    expect(marks(one).some((m) => marks(two).includes(m))).toBe(false);
  });
  it('doesn’t say a key has gone when it only read part of the code', async () => {
    prove('example.org');
    internet.pages['www.example.org/app.js'] = { type: 'text/javascript', body: 'a'.repeat(1_200_000) };
    const r = await look('example.org', 'scripts');
    expect(r).toMatchObject({ outcome: 'partly', problems: [] });
    expect(r.checked).not.toContain('key-in-code');
  });
});

describe('the database', () => {
  const leads = { supabase: { host: `${PROJECT}.supabase.co`, key: FAKE.anon, tables: ['profiles', 'products', 'orders', 'secrets_vault'] }, firebase: null, whole: true };
  it('tells a stranger’s yes from a no, and never asks for the records', async () => {
    prove('example.com');
    const r = await look('example.com', 'data', { leads });
    expect(find(r, 'table-open')).toMatchObject({ key: 'profiles', severity: 'critical' });
    expect(find(r, 'tables-public')).toMatchObject({ more: ['products'], severity: 'low' });
    expect(rules(r)).toEqual(['signup-unconfirmed', 'table-open', 'tables-public']);
    expect(r.checked).toEqual(expect.arrayContaining(['table-open:orders', 'table-open:secrets_vault']));
    expect(asked.filter((a) => a.url.includes('/rest/v1/')).every((a) => a.method === 'HEAD')).toBe(true);
  });
  it('reads only Firebase’s yes or no', async () => {
    prove('example.com');
    internet.pages['little-shop.firebaseio.com/.json'] = { type: 'application/json', body: '{"customers":true}' };
    internet.pages['firestore.googleapis.com/v1/projects/little-shop/databases/(default)/documents/users'] = { status: 403 };
    internet.pages['firestore.googleapis.com/v1/projects/little-shop/databases/(default)/documents/orders'] = { type: 'application/json', body: '{"documents":[{"fields":"private"}]}' };
    const r = await look('example.com', 'data', { leads: { supabase: null, firebase: { project: 'little-shop', key: 'k', database: 'little-shop.firebaseio.com', collections: ['orders', 'recipes'] }, whole: true } });
    expect(rules(r)).toEqual(['collection-open', 'database-open']);
    expect(JSON.stringify(r)).not.toContain('private"');
  });
  it('doesn’t say there’s nothing wrong when it couldn’t find out where the data is', async () => {
    prove('example.org');
    expect(await look('example.org', 'data')).toMatchObject({ outcome: 'couldnt', checked: [] });
    expect(await look('example.org', 'data', { leads: { supabase: null, firebase: null, whole: false } })).toMatchObject({ outcome: 'partly', checked: [] });
    expect(await look('example.org', 'data', { leads: { supabase: null, firebase: null, whole: true } })).toMatchObject({ outcome: 'done', checked: [] });
  });
  it('asks again about a table that was open, even when the code has stopped mentioning it', async () => {
    prove('example.com');
    const r = await look('example.com', 'data', { leads: { ...leads, supabase: { ...leads.supabase, tables: [] } }, again: [{ rule: 'table-open', key: 'profiles' }] });
    expect(find(r, 'table-open', 'profiles')).toBeTruthy();
  });
});

describe('other addresses', () => {
  it('finds the test copy, the ones that are gone, and says what each one shows', async () => {
    prove('example.com');
    const r = await look('example.com', 'addresses');
    expect(r.addresses).toEqual([
      { name: 'admin.example.com', state: 'closed' }, { name: 'app.example.com', state: 'closed' }, { name: 'blog.example.com', state: 'abandoned' },
      { name: 'old.example.com', state: 'dead' }, { name: 'shop.example.com', state: 'abandoned' }, { name: 'staging.example.com', state: 'open' },
    ]);
    expect(find(r, 'abandoned-address', 'shop.example.com')?.more).toEqual(['Microsoft Azure']);
    expect(rules(r)).toEqual(['abandoned-address', 'abandoned-address', 'dead-addresses', 'test-open']);
  });
  it('notices one that wasn’t there before, and looks again at one that’s left the list', async () => {
    prove('example.com');
    const { names } = (await look('example.com', 'addresses')).facts;
    expect(names).toEqual(['staging.example.com', 'app.example.com', 'shop.example.com', 'blog.example.com', 'old.example.com']);
    const before = { names: names!.filter((n) => n !== 'app.example.com') };
    expect((await look('example.com', 'addresses', { before })).problems.filter((p) => p.rule === 'new-address').map((p) => p.key)).toEqual(['app.example.com']);

    internet.pages['api.certspotter.com/v1/issuances'] = { type: 'application/json', body: '[]' };
    const again = [{ rule: 'abandoned-address', key: 'shop.example.com' }] as const;
    expect(find(await look('example.com', 'addresses', { again: [...again] }), 'abandoned-address', 'shop.example.com')).toBeTruthy();
    delete internet.names['CNAME shop.example.com'];
    const after = await look('example.com', 'addresses', { again: [...again] });
    expect(find(after, 'abandoned-address', 'shop.example.com')).toBeUndefined();
    expect(after.checked).toContain('abandoned-address:shop.example.com');
  });
  it('reads a long list page by page, and says when there was more', async () => {
    prove('example.com');
    const page = (more: boolean) => ({ url }: { url: URL }) => {
      const at = Number(url.searchParams.get('after') ?? 0) + 1;
      return { type: 'application/json', headers: { link: `<https://api.certspotter.com/next>; rel="next"; results="${more || at < 2}"` }, body: JSON.stringify([{ id: String(at), dns_names: [`page${at}.example.com`] }]) };
    };
    internet.pages['api.certspotter.com/v1/issuances'] = page(false);
    expect((await look('example.com', 'addresses')).facts.names).toEqual(['page1.example.com', 'page2.example.com']);
    internet.pages['api.certspotter.com/v1/issuances'] = page(true);
    const r = await look('example.com', 'addresses');
    expect(r).toMatchObject({ outcome: 'partly', facts: {} });
    expect(r.notes.join()).toContain('more certificates than we read');
  });
});

describe('pages and links', () => {
  it('finds the ones that don’t open, and doesn’t sign anybody out', async () => {
    prove('example.com');
    const r = await look('example.com', 'links');
    expect(find(r, 'dead-links')?.more).toEqual(['/gone', '/missing.png']);
    expect(asked.some((a) => a.url.includes('log-out'))).toBe(false);
  });
  it('says when it can’t tell', async () => {
    prove('example.edu');
    expect(await look('spa.example.edu', 'links')).toMatchObject({ outcome: 'partly', problems: [], checked: [] });
  });
});

describe('a page or a file made to slow it down', () => {
  it('doesn’t', async () => {
    prove('example.com');
    const blank = '\n'.repeat(200);
    internet.pages['example.com/.env'] = { type: 'text/plain', body: `${blank}# Settings\n${' \n'.repeat(500)}nothing here` };
    (internet.pages['example.com/'] as { body: string }).body = `<title>x</title>${'<a '.repeat(80_000)}`;
    internet.pages['example.com/robots.txt'] = { type: 'text/plain', body: `${Array.from({ length: 700 }, (_, i) => `User-agent: b${i}`).join('\n')}\n${'Disallow: /\n'.repeat(900)}` };
    internet.pages['staging.example.com/'] = { type: 'text/html', body: 'The page you are looking for doesn\'t exist or has been moved '.repeat(600) };
    for (const step of ['front', 'doors', 'scripts', 'addresses', 'links'] as const) {
      expect(await quickest(() => look('example.com', step), 2500), step).toBeLessThan(2500);
    }
  });
  it('still knows a settings file that starts with blank lines and notes', async () => {
    prove('example.com');
    internet.pages['example.com/.env'] = { type: 'text/plain', body: `\n  \n# Settings\n\r\n  # more\n${'\n'.repeat(20)}  export DATABASE_URL=postgres://owner:hunter22@db.example.com/live` };
    expect(find(await look('example.com', 'doors'), 'open-file', '/.env')).toBeTruthy();
  });
});

describe('every step', () => {
  it('stays inside what one run may ask for, only ever reads, and says who it is', async () => {
    prove('example.com');
    internet.names = { ...internet.names, ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`A s${i}.example.com`, ['203.0.114.99']])) };
    internet.pages['api.certspotter.com/v1/issuances'] = { type: 'application/json', body: JSON.stringify([{ dns_names: Array.from({ length: 40 }, (_, i) => `s${i}.example.com`) }]) };
    const leads = { supabase: { host: `${PROJECT}.supabase.co`, key: FAKE.anon, tables: Array.from({ length: 60 }, (_, i) => `user_table_${i}`) }, firebase: null, whole: true };
    for (const step of ['records', 'front', 'doors', 'scripts', 'data', 'addresses', 'links'] as const) {
      asked = [];
      await look('example.com', step, { leads });
      expect(asked.length, step).toBeLessThanOrEqual(44);
      expect(asked.every((a) => a.method === 'GET' || a.method === 'HEAD' || a.url === 'https://api.osv.dev/v1/query'), step).toBe(true);
    }
  });
  it('has enough left to finish when the code is on the page and the website lives at www', async () => {
    const page = internet.pages['www.example.org/'] as { body: string };
    page.body = page.body.replace('<title>', `<meta name="founder-security" content="${CODE}"><title>`);
    internet.names['A www.example.org'] = ['203.0.114.21'];
    // Everything asked for at the plain name is sent on to www first.
    const plain = fetch;
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      const to = new URL(input);
      if (to.hostname !== 'example.org') return plain(input, init);
      asked.push({ method: 'GET', url: input });
      return new Response(null, { status: 301, headers: { location: `https://www.example.org${to.pathname}` } });
    });
    for (const step of ['front', 'doors', 'scripts', 'links'] as const) {
      asked = [];
      const r = await look('example.org', step);
      expect(asked.length, step).toBeLessThanOrEqual(44);
      expect(r.outcome, `${step}: ${r.notes.join(' ')}`).toBe('done');
    }
  });
  it('refuses anything that isn’t an ordinary address on the public internet', async () => {
    const out = new Outside(env as AppEnv);
    for (const bad of ['http://127.0.0.1/', 'http://localhost/', 'http://[::1]/', 'https://example.com:8443/', 'https://user:pass@example.com/', 'ftp://example.com/', 'http://printer.local/', 'http://2130706433/']) expect(await out.ask(bad), bad).toEqual({ why: 'refused' });
    expect(asked).toEqual([]);
  });
});
