import { dayOf } from '../../shared/dates.ts';
import type { Protection } from '../../shared/watch/rules.ts';
import type { StepResult } from '../../shared/watch/types.ts';
import { fromAddresses, fromGenerator, fromHeaders, fromHosts, fromLinks, wordpress } from './known.ts';
import { AGENT, type Outside, readJson, type Reply } from './outside.ts';
import { type Page, readPage, resolved } from './page.ts';
import { isPage, Notes, sameSite, type Site, turnedAway } from './site.ts';

/** Enough for almost every home page. Some hide their pictures inside it and run to several megabytes. */
const PAGE = 250_000;
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

/** One visit to the home page, the way anybody's browser would make it. */
export async function front(out: Outside, site: Site, today = dayOf()): Promise<StepResult> {
  const n = new Notes('front');
  const { host } = site;
  const stay = sameSite(host);

  const rules = await out.visit(`https://${host}/robots.txt`, { stay, read: 20_000 });
  const asked = robots(rules.reply?.status === 200 && !isPage(rules.reply) ? rules.reply.body : '');
  if (asked.us) return n.missed('This website asks our checker to stay away, so we did.', true).result();

  let seen = await out.visit(`https://${host}/`, { stay, read: PAGE });
  // Everybody has a bad moment. We only call it broken if it happens twice.
  if (seen.why === 'silent' || (seen.reply && seen.reply.status >= 500 && !turnedAway(seen.reply))) { await wait(700); seen = await out.visit(`https://${host}/`, { stay, read: PAGE }); }
  // Some websites only answer with www. in front.
  if (!seen.reply && seen.why !== 'certificate' && !host.startsWith('www.')) { const www = await out.visit(`https://www.${host}/`, { stay, read: PAGE }); if (www.reply) seen = www; }

  if (!seen.reply) {
    const { why } = seen;
    const plain = await out.visit(`http://${host}/`, { stay, read: PAGE });
    if (why === 'refused' || why === 'spent') return n.missed('This address leads somewhere we don’t go, such as a private network.', true).result();
    if (why === 'certificate') n.problem('bad-certificate');
    else if (plain.reply && plain.reply.url.protocol === 'http:' && !plain.left) n.looked('site-down').problem('no-https');
    else if (plain.left) return movedTo(n, site, plain.left).result();
    // The name leads nowhere. The check on the domain says so, and once is enough.
    else if (why === 'address') return n.missed('There’s nothing at this address to look at.', true).result();
    else return n.problem('site-down').result();
    if (plain.reply && plain.reply.status === 200) await read(n, out, plain.reply, today);
    return n.result();
  }
  n.looked('site-down', 'bad-certificate', 'no-https');
  if (seen.left) return movedTo(n, site, seen.left).result();
  n.facts.movedTo = '';
  n.looked('sent-away');

  const { reply } = seen;
  n.found(fromHeaders(reply.headers), fromHosts([reply.url.hostname, ...(await out.name(reply.url.hostname, 'A')).alias]));
  if (turnedAway(reply)) {
    return n.missed(reply.status === 401 ? 'Your website asks for a password before it shows anything, so we saw nothing behind it.' : 'Your website turned our checker away, so we couldn’t read your home page. That’s often its protection doing its job.', true).result();
  }

  if (reply.url.protocol === 'https:') {
    const { reply: http, left } = await out.visit(`http://${host}/`, { stay });
    n.looked('http-open');
    if (http && !left && http.url.protocol === 'http:' && http.status === 200) n.problem('http-open');
  } else n.problem('no-https');

  n.looked('page-error');
  if (reply.status === 404 || reply.status === 410 || reply.status >= 500) return n.problem('page-error', { place: String(reply.status) }).result();
  if (reply.status >= 400) return n.missed(`Your website answered our checker with error ${reply.status}. That may only be how it treats programs, so open it yourself to be sure.`, true).result();
  if (!isPage(reply)) return n.missed('Your home page isn’t a web page we can read.').result();

  n.looked('hidden-from-search');
  if (asked.everyone) n.problem('hidden-from-search');
  await read(n, out, reply, today, seen.trail);
  return n.result();
}

function movedTo(n: Notes, site: Site, to: URL) {
  n.facts.movedTo = to.hostname;
  n.looked('sent-away').missed(`This address sends people to ${to.hostname}. Check that one too.`, true);
  const before = site.before?.movedTo;
  if (before !== undefined && before !== to.hostname) n.problem('sent-away', { place: to.hostname, more: before ? [before] : [] });
  return n;
}

const STARTING_PAGES = /^(?:welcome to (?:nginx|openresty|caddy)|apache\d? .*default page|(?:apache )?http server test page|test page for the |iis windows|domain default page|default web site page|index of \/|it works!?$|default parallels|future home of something|web server's default page)/i;
const SAMPLE_TITLES = new Set([
  'vite + react', 'vite + react + ts', 'vite + react + shadcn', 'vite app', 'vite + vue', 'vite + svelte', 'vite + preact', 'vite_react_shadcn_ts', 'react app', 'create next app', 'next.js app', 'svelte app', 'nuxt app', 'my app', 'my v0 project', 'v0 app',
  'lovable app', 'lovable generated project', 'blank canvas', 'untitled', 'new project', 'document', 'my site', 'website title', 'your site title', 'my wordpress site', 'my wordpress blog',
]);
const SAMPLES = /lovable generated project|generated by create next app|web site created using create-react-app|created with v0|just another wordpress site|lorem ipsum dolor|lovable\.dev\/opengraph-image/i;

async function read(n: Notes, out: Outside, reply: Reply, today: string, trail: URL[] = []) {
  const { headers, body, url } = reply;
  const page = readPage(body);
  const secure = url.protocol === 'https:';

  n.looked('wordpress-install', 'default-page', 'placeholder', 'local-links', 'weak-cookies', 'missing-protections');
  if (trail.some((t) => /\/wp-admin\/(?:install|setup-config)\.php/.test(t.pathname))) { n.problem('wordpress-install').found([wordpress]); return; }
  if (STARTING_PAGES.test(page.title)) { n.problem('default-page', { place: page.title }); return; }

  const sample = SAMPLE_TITLES.has(page.title.toLowerCase()) ? page.title : SAMPLES.exec(body)?.[0];
  if (sample) n.problem('placeholder', { place: sample });
  if (/\bnoindex\b|^none$/i.test(`${page.meta('robots')} ${page.meta('googlebot')} ${headers.get('x-robots-tag') ?? ''}`.trim())) n.problem('hidden-from-search');

  const local = page.tags.flatMap((t) => [t.at.href, t.at.src, t.at.action, t.at.content]).filter((v): v is string => /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(v ?? ''));
  if (local.length) n.problem('local-links', { more: [...new Set(local)].slice(0, 5) });
  if (secure) {
    n.looked('mixed-content');
    const loose = page.tags.flatMap((t) => [t.name === 'script' || t.name === 'iframe' ? t.at.src : t.name === 'form' ? t.at.action : t.name === 'link' && /stylesheet/i.test(t.at.rel ?? '') ? t.at.href : '']).filter((v): v is string => /^http:\/\/(?!localhost|127\.)/i.test(v ?? ''));
    if (loose.length) n.problem('mixed-content', { more: [...new Set(loose)].slice(0, 5) });
  }

  const missing = protections(headers, secure);
  if (missing.length) n.problem('missing-protections', { more: missing });
  const cookies = weakCookies(reply.cookies, secure);
  if (cookies.length) n.problem('weak-cookies', { more: cookies });

  services(n, page, body, url);
  await versions(n, out, page, body, headers, today);
}

export function protections(headers: Headers, secure: boolean): Protection[] {
  const policy = headers.get('content-security-policy') ?? '';
  return [
    secure && !headers.get('strict-transport-security') && 'hsts',
    !headers.get('x-frame-options') && !/frame-ancestors/i.test(policy) && 'framing',
    !/nosniff/i.test(headers.get('x-content-type-options') ?? '') && 'sniffing',
  ].filter((x): x is Protection => Boolean(x));
}

/** Only cookies whose names say they keep somebody signed in. The ones meant to be read by the page, against forged forms, are left alone. */
export function weakCookies(cookies: string[], secure: boolean): string[] {
  return cookies.flatMap((c) => {
    const [pair = '', ...rest] = c.split(';');
    const name = pair.split('=')[0]!.trim();
    if (!/sess|auth|token|jwt|login|logged|remember|^sid$|\bsid\b/i.test(name) || /csrf|xsrf|anon|visitor|consent/i.test(name)) return [];
    const has = (what: string) => rest.some((r) => r.trim().toLowerCase() === what);
    return !has('httponly') || (secure && !has('secure')) ? [name] : [];
  });
}

const ADDRESSES = /(?:https?:)?\/\/(?:[a-z0-9_-]+\.)+[a-z]{2,}(?:\/[^\s"'`<>\\)]*)?/gi;
function services(n: Notes, page: Page, body: string, url: URL) {
  const named = [...new Set((body.match(ADDRESSES) ?? []).slice(0, 3000))];
  n.found(fromGenerator(page.meta('generator')), fromAddresses(named, 'page'), fromLinks(resolved(page.urls('a', 'href'), url.href).map((u) => u.href)));
  if (/\/wp-(?:content|includes)\//.test(body)) n.found([wordpress]);
}

const newer = (a: string, b: string) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i += 1) { const d = (x![i] ?? 0) - (y![i] ?? 0); if (d) return d > 0; } return false; };

async function versions(n: Notes, out: Outside, page: Page, body: string, headers: Headers, today: string) {
  const php = /PHP\/(\d+\.\d+)(?:\.\d+)?/i.exec(`${headers.get('x-powered-by') ?? ''} ${headers.get('server') ?? ''}`)?.[1];
  if (php) {
    const { reply } = await out.ask('https://www.php.net/releases/states.php', { read: 60_000 });
    const known = readJson<Record<string, Record<string, { state?: string; security_support_end?: string }>>>(reply?.body ?? '')?.[php.split('.')[0]!]?.[php];
    const ended = known?.security_support_end?.slice(0, 10);
    if (known) n.looked('old-php');
    if (known?.state === 'eol' && ended && ended < today) n.problem('old-php', { place: php, more: [ended] });
  } else n.looked('old-php');

  const wp = /^WordPress (\d+\.\d+(?:\.\d+)?)/i.exec(page.meta('generator'))?.[1] ?? /wp-(?:includes|emoji)[^"'\s]*[?&]ver=(\d+\.\d+(?:\.\d+)?)["'&]/.exec(body)?.[1];
  if (!wp) { n.looked('old-wordpress'); return; }
  const { reply } = await out.ask('https://api.wordpress.org/core/version-check/1.7/', { read: 60_000 });
  const offers = readJson<{ offers?: { version?: string }[] }>(reply?.body ?? '')?.offers?.map((o) => String(o.version)) ?? [];
  if (!offers.length) return;
  n.looked('old-wordpress');
  const line = wp.split('.').slice(0, 2).join('.');
  const fixed = offers.find((o) => o.split('.').slice(0, 2).join('.') === line);
  if (fixed ? newer(fixed, wp) : offers.every((o) => newer(o, wp))) n.problem('old-wordpress', { place: wp, more: fixed ? [fixed] : [] });
}

/** Whether a website asks us by name to stay away, and whether it asks everybody to. */
export function robots(text: string): { us: boolean; everyone: boolean } {
  const shut = new Map<string, boolean>();
  let names: string[] = [];
  let naming = false;
  for (const line of text.slice(0, 20_000).split(/\r?\n/)) {
    const [, key = '', value = ''] = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line) ?? [];
    const what = key.toLowerCase();
    if (what === 'user-agent') { if (!naming) names = []; naming = true; names.push(value.trim().toLowerCase()); }
    else if (what) { naming = false; if ((what === 'disallow' && value.trim() === '/') || (what === 'allow' && /^\/?\*?$/.test(value.trim()))) for (const name of names) shut.set(name, what === 'disallow'); }
  }
  return { us: shut.get(AGENT.toLowerCase()) ?? false, everyone: shut.get('*') ?? false };
}
