/**
 * A pretend internet, so the website check can be tested without touching anybody's website. It has the
 * services we ask (name records, registries, lists of weaknesses) and a few websites with known problems.
 * The same one answers the quick tests and the browser tests. The names are ones nobody can own.
 */
import { createHash } from 'node:crypto';

export type Page = { status?: number; type?: string; body?: string; headers?: Record<string, string>; cookies?: string[] };
export type Visit = { url: URL; method: string; headers: Headers; body: string };
type Answer = Page | ((visit: Visit) => Page);
export type Internet = {
  /** 'A example.com' and so on. A name with no entry of any kind doesn't exist. */
  names: Record<string, string[]>;
  /** By address without the https://, or with http:// in front for the unprotected copy. */
  pages: Record<string, Answer>;
  /** Have I Been Pwned: every company on its list, and which of them had an address. */
  hacked: Hacked[];
  had: Record<string, string[]>;
  /** Gravatar: what an address's public profile says. */
  profiles: Record<string, Record<string, unknown>>;
};
/** The way they send it, with a few things we have no use for. */
export type Hacked = {
  Name: string; Title: string; Domain: string; BreachDate: string; AddedDate: string; ModifiedDate: string; PwnCount: number; Description: string; LogoPath: string; DataClasses: string[];
  IsVerified: boolean; IsFabricated: boolean; IsSensitive: boolean; IsRetired: boolean; IsSpamList: boolean; IsMalware: boolean; IsStealerLog: boolean;
};
export const hackedCompany = (Title: string, Domain: string, day: string, DataClasses: string[], rest: Partial<Hacked> = {}): Hacked => ({
  Name: Title.replace(/[^A-Za-z0-9]/g, ''), Title, Domain, BreachDate: day, AddedDate: `${day.slice(0, 4)}-12-20T08:00:00Z`, ModifiedDate: `${day.slice(0, 4)}-12-20T08:00:00Z`, PwnCount: 120_000,
  Description: `In ${day.slice(0, 4)}, <a href="https://${Domain || 'example.com'}">${Title}</a> was hacked.<script>alert(1)</script>`, LogoPath: 'https://logos.example/one.png', DataClasses,
  IsVerified: true, IsFabricated: false, IsSensitive: false, IsRetired: false, IsSpamList: false, IsMalware: false, IsStealerLog: false, ...rest,
});

const html = (head: string, body = '<p>Hello</p>', rest: Omit<Page, 'body'> = {}): Page => ({ type: 'text/html; charset=utf-8', body: `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`, ...rest });
const json = (value: unknown, rest: Omit<Page, 'body'> = {}): Page => ({ type: 'application/json', body: JSON.stringify(value), ...rest });
const script = (body: string): Page => ({ type: 'text/javascript', body });
const moved = (to: string, status = 301): Page => ({ status, headers: { location: to } });
const missing: Page = html('<title>Not found</title>', '<h1>Not found</h1>', { status: 404 });
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

/* Made to look like keys, and put together here so that nothing in this file is mistaken for a real one. */
const token = (claims: object) => ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(claims), 'not a real signature at all'].map((p) => btoa(p).replace(/=+$/, '')).join('.');
export const PROJECT = 'abcdefghijklmnopqrst';
export const FAKE = {
  stripe: ['sk', 'live', '51'].join('_').replace('51', `51${'Ab3dE'.repeat(18)}`),
  openai: ['sk', 'proj', 'x7Gh'.repeat(12)].join('-'),
  anon: token({ iss: 'supabase', ref: PROJECT, role: 'anon' }),
  service: token({ iss: 'supabase', ref: PROJECT, role: 'service_role' }),
  practice: `${['pk', 'test'].join('_')}_51${'Zz9'.repeat(20)}`,
};

const registry = (domain: string, ends: string, status: string[], company = 'Namecheap, Inc.') => json({
  ldhName: domain, status, events: [{ eventAction: 'registration', eventDate: '2020-01-01T00:00:00Z' }, { eventAction: 'expiration', eventDate: ends }],
  entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['version', {}, 'text', '4.0'], ['fn', {}, 'text', company]]] }],
}, { type: 'application/rdap+json' });

const FULL_PROTECTION = { 'strict-transport-security': 'max-age=31536000', 'content-security-policy': 'frame-ancestors \'none\'', 'x-content-type-options': 'nosniff' };

/** example.com has everything wrong with it. example.org has nothing wrong. */
export function pretendInternet(): Internet {
  return {
    names: {
      'A example.com': ['203.0.114.10'],
      'NS example.com': ['dns1.registrar-servers.com.', 'dns2.registrar-servers.com.'],
      'MX example.com': ['1 smtp.google.com.'],
      'A smtp.google.com': ['203.0.114.200'],
      'TXT example.com': ['google-site-verification=abc', 'v=spf1 include:_spf.google.com +all', 'stripe-verification=0123'],
      'TXT resend._domainkey.example.com': ['p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCB'],
      'A staging.example.com': ['203.0.114.11'],
      'A app.example.com': ['203.0.114.12'],
      'A admin.example.com': ['203.0.114.13'],
      'CNAME shop.example.com': ['oldshop.azurewebsites.net.'],
      'CNAME blog.example.com': ['someone.github.io.'],
      'A someone.github.io': ['185.199.108.153'],
      'A old.example.com': ['203.0.114.14'],
      'A cdn.example.com': ['203.0.114.15'],

      'A example.org': ['203.0.114.20'],
      'NS example.org': ['ada.ns.cloudflare.com.', 'bob.ns.cloudflare.com.'],
      'MX example.org': ['1 smtp.google.com.'],
      'TXT example.org': ['v=spf1 include:_spf.google.com -all'],
      'TXT _dmarc.example.org': ['v=DMARC1; p=reject; rua=mailto:reports@example.org'],

      'A example.net': ['203.0.114.30'],
      'A tidy-tiger.lovable.app': ['185.158.133.1'],
      'A inside.example.edu': ['10.0.0.5'],
      'A down.example.edu': ['203.0.114.40'],
      'A plain.example.edu': ['203.0.114.41'],
      'A expired.example.edu': ['203.0.114.42'],
      'A guarded.example.edu': ['203.0.114.43'],
      'A private.example.edu': ['203.0.114.44'],
      'A spa.example.edu': ['203.0.114.45'],
      'A repairs.example.edu': ['203.0.114.46'],
    },
    pages: {
      /* ---------- The services we ask ---------- */
      'rdap.verisign.com/com/v1/domain/example.com': registry('example.com', days(12), ['active']),
      'rdap.publicinterestregistry.org/rdap/domain/example.org': registry('example.org', days(400), ['client transfer prohibited'], 'Cloudflare, Inc.'),
      'rdap.verisign.com/net/v1/domain/example.net': registry('example.net', days(400), ['client transfer prohibited']),
      'rdap.org/domain/example.edu': moved('https://rdap.example.edu/domain/example.edu', 302),
      'rdap.example.edu/domain/example.edu': registry('example.edu', days(400), ['client transfer prohibited']),
      'www.php.net/releases/states.php': json({ 7: { 7.4: { state: 'eol', security_support_end: '2022-11-28T00:00:00+00:00' } }, 8: { 8.4: { state: 'stable', security_support_end: '2028-12-31T00:00:00+00:00' } } }),
      'api.wordpress.org/core/version-check/1.7/': json({ offers: [{ version: '7.2' }, { version: '7.1.5' }, { version: '6.4.15' }] }),
      'api.osv.dev/v1/query': ({ body }) => {
        const { package: { name }, version } = JSON.parse(body) as { package: { name: string }; version: string };
        const weak = (fixed: string, severity: string) => ({ id: `TEST-${fixed}`, database_specific: { severity }, affected: [{ package: { name }, ranges: [{ events: [{ introduced: '1.0.0' }, { fixed }] }] }] });
        return json(name === 'jquery' && version === '1.12.4' ? { vulns: [weak('3.4.0', 'MODERATE'), weak('3.5.0', 'MODERATE')] } : name === 'next' && version === '15.0.0' ? { vulns: [weak('15.0.5', 'CRITICAL')] } : {});
      },
      'api.certspotter.com/v1/issuances': ({ url }) => json(url.searchParams.get('domain') === 'example.com'
        ? [{ dns_names: ['example.com', '*.example.com'] }, { dns_names: ['staging.example.com', 'app.example.com'] }, { dns_names: ['shop.example.com', 'blog.example.com', 'old.example.com'] }] : [{ dns_names: ['example.org', 'www.example.org'] }]),
      [`${PROJECT}.supabase.co/auth/v1/settings`]: json({ external: { email: true, google: false }, disable_signup: false, mailer_autoconfirm: true }),
      ...Object.fromEntries(['profiles', 'products', 'orders', 'secrets_vault'].map((table) => [`${PROJECT}.supabase.co/rest/v1/${table}`, ({ headers, method }: Visit): Page => (
        method !== 'HEAD' ? { status: 500, body: 'the check must never ask for the records themselves' }
          : headers.get('apikey') !== FAKE.anon ? { status: 401 }
            : table === 'orders' ? { status: 401, body: '' } : { status: 200, headers: { 'content-range': table === 'secrets_vault' ? '*/*' : '0-0/*' } })])),

      /* ---------- A website with everything wrong ---------- */
      'http://example.com/': html('<title>Vite + React</title>'),
      'example.com/': html(
        `<title>Vite + React</title><meta name="description" content="Lovable Generated Project"><meta name="robots" content="noindex"><meta name="generator" content="WordPress 6.4.2">
         <script src="http://cdn.example.com/old.js"></script><script src="/assets/index-abc123.js" type="module"></script><script src="https://code.jquery.com/jquery-1.12.4.min.js"></script><script src="https://js.stripe.com/v3/"></script>`,
        '<a href="/about">About</a><a href="/gone">Gone</a><a href="/log-out">Log out</a><a href="http://localhost:3000/pricing">Pricing</a><a href="https://www.instagram.com/example">Instagram</a><img src="/missing.png" alt="">',
        { headers: { 'x-powered-by': 'PHP/7.4.33' }, cookies: ['session_id=abc; Path=/', 'XSRF-TOKEN=abc; Path=/', '_ga=1; Path=/'] },
      ),
      'http://cdn.example.com/old.js': script('var old = 1;'),
      'example.com/about': html('<title>About</title>'),
      'example.com/assets/index-abc123.js': script(`const a="https://${PROJECT}.supabase.co",b="${FAKE.anon}";const c=createClient(a,b);c.from("profiles").select();c.from("products").select();c.from("orders").select();c.from("secrets_vault");c.storage.from("avatars");Array.from("abc");
        const pay="${FAKE.stripe}";const ai="${FAKE.openai}";const p="${FAKE.practice}";import("./assets/later-def456.js");const l=["assets/later-def456.js"];
        //# sourceMappingURL=index-abc123.js.map`),
      'example.com/assets/later-def456.js': script(`const boss="${FAKE.service}";window.next={version:"15.0.0",appDir:!0};const maps="AIza${'Sy3'.repeat(11)}ab";`),
      'example.com/assets/index-abc123.js.map': json({ version: 3, sources: ['src/App.tsx'] }),
      'example.com/.env': { type: 'text/plain', body: 'DATABASE_URL=postgres://owner:hunter22@db.example.com/live\nNOTHING=here' },
      'example.com/.git/HEAD': { type: 'text/plain', body: 'ref: refs/heads/main\n' },
      'example.com/backup.sql': { type: 'application/sql', body: '-- PostgreSQL database dump\nCREATE TABLE users (id int);' },
      'example.com/uploads/': html('<title>Index of /uploads</title>'),
      'example.com/phpinfo.php': html('<title>PHP 7.4.33 - phpinfo()</title>', 'PHP Version 7.4.33'),
      'staging.example.com/': html('<title>Staging</title>'),
      'app.example.com/': html('<title>Sign in</title>', '<form><input type="password" name="p"></form>'),
      'admin.example.com/': { status: 401 },
      'blog.example.com/': html('<title>Site not found</title>', '<p>There isn\'t a GitHub Pages site here.</p>', { status: 404 }),

      /* ---------- A website with nothing wrong ---------- */
      'http://example.org/': moved('https://example.org/'),
      'example.org/': moved('https://www.example.org/', 308),
      'www.example.org/': html('<title>Larkrise, bookkeeping for florists</title><script src="/app.js"></script>', '<a href="/prices">Prices</a>', { headers: FULL_PROTECTION, cookies: ['session=abc; Path=/; Secure; HttpOnly; SameSite=Lax'] }),
      'www.example.org/app.js': script('console.log("hello")'),
      'www.example.org/prices': html('<title>Prices</title>'),
      'www.example.org/.well-known/security.txt': { type: 'text/plain', body: 'Contact: mailto:security@example.org\nExpires: 2030-01-01T00:00:00Z' },

      /* ---------- Websites with one particular thing about them ---------- */
      'example.net/': moved('https://example.org/'),
      'http://example.net/': moved('https://example.org/'),
      'tidy-tiger.lovable.app/': html('<title>Tidy Tiger</title>', '<p>Hi</p>', { headers: FULL_PROTECTION }),
      'http://tidy-tiger.lovable.app/': moved('https://tidy-tiger.lovable.app/'),
      'http://plain.example.edu/': html('<title>Only the old way</title>'),
      'expired.example.edu/': { status: 526, body: 'error code: 526' },
      'http://expired.example.edu/': html('<title>Fine without the lock</title>'),
      'guarded.example.edu/': html('<title>Just a moment...</title>', '', { status: 403, headers: { 'cf-mitigated': 'challenge' } }),
      'repairs.example.edu/': html('<title>Repairs</title>', '<p>Hi</p>', { headers: FULL_PROTECTION }),
      'http://repairs.example.edu/': moved('https://repairs.example.edu/'),
      'repairs.example.edu/.env': { type: 'text/plain', body: 'DATABASE_URL=postgres://owner:hunter22@db.example.edu/live' },
      'private.example.edu/robots.txt': { type: 'text/plain', body: 'User-agent: *\nDisallow: /admin\n\nUser-agent: FounderSecurityCheck\nDisallow: /' },
      'private.example.edu/': html('<title>Leave us alone</title>'),
      ...Object.fromEntries(['', '.env', 'backup.sql', 'about'].map((p) => [`spa.example.edu/${p}`, html('<title>One page for everything</title>', '<a href="/about">About</a>', { headers: FULL_PROTECTION })])),
    },
    hacked: [
      hackedCompany('Adobe', 'adobe.com', '2013-10-04', ['Email addresses', 'Password hints', 'Passwords', 'Usernames'], { PwnCount: 152_445_165 }),
      hackedCompany('Dropbox', 'dropbox.com', '2012-07-01', ['Email addresses', 'Passwords'], { PwnCount: 68_648_009 }),
      hackedCompany('Petal and Post', 'petal-and-post.example', '2024-03-11', ['Dates of birth', 'Email addresses', 'Names', 'Partial credit card data', 'Phone numbers', 'Physical addresses']),
      hackedCompany('Quillmart', 'quillmart.example', '2021-05-02', ['Bank account numbers', 'Email addresses', 'Passport numbers'], { PwnCount: 40 }),
      hackedCompany('MyFitness Diary', 'myfitnessdiary.example', '2019-02-14', ['Email addresses', 'Usernames'], { PwnCount: 9_000_000 }),
      hackedCompany('Big Pile of Passwords', '', '2019-01-07', ['Email addresses', 'Passwords'], { IsVerified: false }),
      hackedCompany('Stolen by a virus', '', '2025-01-13', ['Email addresses', 'Passwords'], { IsStealerLog: true }),
      hackedCompany('Junk Mail List', '', '2017-08-28', ['Email addresses'], { IsSpamList: true }),
      hackedCompany('Quiet Corner', 'quiet-corner.example', '2015-07-19', ['Email addresses', 'Private messages'], { IsSensitive: true }),
      hackedCompany('Never Happened', 'never-happened.example', '2016-01-01', ['Passwords'], { IsFabricated: true }),
      hackedCompany('Taken Back', 'taken-back.example', '2016-02-01', ['Passwords'], { IsRetired: true }),
    ],
    had: {},
    profiles: {},
  };
}

const TYPES: Record<string, number> = { A: 1, NS: 2, CNAME: 5, MX: 15, TXT: 16, AAAA: 28 };

/** The address book. It follows one name to another, the way the real one does. */
function lookUp({ names }: Internet, name: string, type: string): Page {
  const answers: { name: string; type: number; TTL: number; data: string }[] = [];
  let at = name;
  for (let i = 0; i < 4; i += 1) {
    const alias = names[`CNAME ${at}`]?.[0];
    if (!alias || type === 'CNAME') break;
    answers.push({ name: at, type: 5, TTL: 300, data: alias });
    at = alias.replace(/\.$/, '');
  }
  for (const data of names[`${type} ${at}`] ?? []) answers.push({ name: at, type: TYPES[type]!, TTL: 300, data: type === 'TXT' ? `"${data}"` : data });
  const exists = Object.keys(names).some((k) => k.endsWith(` ${at}`));
  return json({ Status: exists ? 0 : 3, Answer: answers.length ? answers : undefined }, { type: 'application/dns-json' });
}

/** They want to know who's asking, and only the part about a person needs a key. The ones that say something private are never given away. */
function haveIBeenPwned({ hacked, had }: Internet, { url, headers }: Visit): Page {
  if (!headers.get('user-agent')?.startsWith('FounderSecurity')) return { status: 403, body: 'Say who you are' };
  const path = url.pathname.replace('/api/v3/', '');
  if (path === 'breaches') return json(hacked);
  if (path === 'latestbreach') return json(hacked.toSorted((a, b) => b.AddedDate.localeCompare(a.AddedDate))[0]);
  if (!path.startsWith('breachedAccount/')) return missing;
  if (headers.get('hibp-api-key') !== '0'.repeat(32)) return json({ statusCode: 401, message: 'Access denied due to improperly formed hibp-api-key.' }, { status: 401 });
  const names = had[decodeURIComponent(path.slice('breachedAccount/'.length))] ?? [];
  const found = hacked.filter((h) => names.includes(h.Name) && !h.IsSensitive && !h.IsRetired);
  return found.length ? json(url.searchParams.get('truncateResponse') === 'false' ? found : found.map(({ Name }) => ({ Name }))) : { status: 404 };
}

/** Profiles are found by a scrambled address, so that's all it ever hears. */
function gravatar({ profiles }: Internet, url: URL): Page {
  const profile = Object.entries(profiles).find(([email]) => url.pathname.endsWith(`/${createHash('sha256').update(email).digest('hex')}`))?.[1];
  if (url.hostname === 'gravatar.com') return profile?.photo ? { type: 'image/png' } : { status: 404 };
  return profile ? json({ display_name: '', profile_url: 'https://gravatar.com/someone', avatar_url: 'https://0.gravatar.com/avatar/0', location: '', description: '', job_title: '', company: '', verified_accounts: [], ...profile }) : json({ error: 'Profile not found' }, { status: 404 });
}

export type Asked = { method: string; url: string };

/** Answers one request. Everything that was asked for is written down, so tests can say what must never be. */
export function answer(internet: Internet, visit: Visit, asked: Asked[] = []): Page {
  const { url, method } = visit;
  asked.push({ method, url: url.href });
  if (url.hostname === 'cloudflare-dns.com') return lookUp(internet, url.searchParams.get('name')!, url.searchParams.get('type')!);
  const at = `${url.hostname}${url.pathname}`;
  const page = internet.pages[url.protocol === 'http:' ? `http://${at}` : at];
  if (page) return typeof page === 'function' ? page(visit) : page;
  if (url.hostname === 'haveibeenpwned.com') return haveIBeenPwned(internet, visit);
  if (url.hostname === 'gravatar.com' || url.hostname === 'api.gravatar.com') return gravatar(internet, url);
  const site = Object.keys(internet.pages).some((p) => p.startsWith(url.protocol === 'http:' ? `http://${url.hostname}/` : `${url.hostname}/`));
  if (site) return url.hostname === 'spa.example.edu' ? internet.pages['spa.example.edu/'] as Page : missing;
  const known = ['A', 'CNAME'].some((t) => internet.names[`${t} ${url.hostname}`]);
  return known ? { status: 522, body: 'error code: 522' } : { status: 530, body: 'error code: 1016' };
}

/** In the shape that fetch gives back. */
export function toResponse(page: Page, method = 'GET'): Response {
  const headers = new Headers({ 'content-type': page.type ?? 'text/plain', ...page.headers });
  for (const c of page.cookies ?? []) headers.append('set-cookie', c);
  return new Response(method === 'HEAD' || [204, 304].includes(page.status ?? 200) ? null : page.body ?? '', { status: page.status ?? 200, headers });
}
