import { plainHost } from '../../shared/watch/address.ts';
import type { Leads, Severity, StepResult } from '../../shared/watch/types.ts';
import { type Practice, readCode, readToken } from './code.ts';
import { fromAddresses } from './known.ts';
import { each, type Outside, readJson } from './outside.ts';
import { readPage, resolved } from './page.ts';
import { domainOf, home, isPage, Notes, opened, type Site } from './site.ts';

/** How much of a website's code we read in one go. Enough for all of most, and it keeps each run quick. */
const FILES = 14;
const BYTES = 1_600_000;
const LARGEST = 1_000_000;

type Library = { name: string; pkg: string; inUrl?: RegExp; inCode?: RegExp };
const LIBRARIES: Library[] = [
  { name: 'Next.js', pkg: 'next' },
  { name: 'jQuery', pkg: 'jquery', inUrl: /\bjquery(?:[@/-]|(?:\.min)?\.js\?ver=)(\d+\.\d+\.\d+)/i, inCode: /jQuery (?:JavaScript Library )?v(\d+\.\d+\.\d+)/ },
  { name: 'jQuery UI', pkg: 'jquery-ui', inUrl: /\bjquery-?ui[@/-](\d+\.\d+\.\d+)/i, inCode: /jQuery UI - v(\d+\.\d+\.\d+)/ },
  { name: 'Bootstrap', pkg: 'bootstrap', inUrl: /\bbootstrap[@/-](\d+\.\d+\.\d+)/i, inCode: /Bootstrap v(\d+\.\d+\.\d+)/ },
  { name: 'AngularJS', pkg: 'angular', inUrl: /\bangular(?:\.?js)?[@/-](1\.\d+\.\d+)/i, inCode: /AngularJS v(1\.\d+\.\d+)/ },
  { name: 'Vue', pkg: 'vue', inUrl: /\bvue[@/](\d+\.\d+\.\d+)/i, inCode: /Vue\.js v(\d+\.\d+\.\d+)/ },
  { name: 'Lodash', pkg: 'lodash', inUrl: /\blodash(?:\.js)?[@/](\d+\.\d+\.\d+)/i },
  { name: 'Moment', pkg: 'moment', inUrl: /\bmoment(?:\.js)?[@/](\d+\.\d+\.\d+)/i, inCode: /\bmoment[\s\S]{0,40}version : (\d+\.\d+\.\d+)|\/\/! version : (\d+\.\d+\.\d+)/ },
  { name: 'DOMPurify', pkg: 'dompurify', inUrl: /\bdompurify[@/](\d+\.\d+\.\d+)/i, inCode: /DOMPurify (\d+\.\d+\.\d+)/ },
  { name: 'Axios', pkg: 'axios', inUrl: /\baxios[@/](\d+\.\d+\.\d+)/i },
  { name: 'Handlebars', pkg: 'handlebars', inUrl: /\bhandlebars(?:\.js)?[@/](\d+\.\d+\.\d+)/i },
];

/** Reads the code the website sends to every visitor, looking for things that shouldn't be in it. */
export async function scripts(out: Outside, site: Site): Promise<StepResult> {
  const n = new Notes('scripts');
  const at = await home(out, site.host);
  const front = opened(at, n);
  if (!front) return n.result();

  const seen = new Reading(site);
  const page = readPage(front.body);
  const later = await seen.add(front.body, 'your home page', '/');
  const all = resolved([...page.urls('script', 'src'), ...page.tags.filter((t) => t.name === 'link' && /modulepreload|preload/i.test(t.at.rel ?? '') && /\.m?js(?:$|\?)/.test(t.at.href ?? '')).map((t) => t.at.href!), ...later], front.url.href);
  /** Other companies' code isn't theirs to put right. Under the same domain it is, once they've shown that the domain's theirs. */
  const near = (u: URL) => domainOf(u.hostname) === site.domain;
  const ours = (u: URL) => plainHost(u.hostname) === site.host || (site.whole && near(u));
  const queue = all.filter(ours);
  const known = new Set(queue.map((u) => u.href));

  for (const u of all) seen.library(u.href);

  let bytes = 0;
  let files = 0;
  let whole = true;
  while (queue.length && files < FILES && bytes < BYTES) {
    const next = queue.splice(0, Math.min(3, FILES - files));
    const room = Math.min(LARGEST, Math.floor((BYTES - bytes) / next.length));
    for (const { url, reply } of await each(next, async (url) => ({ url, reply: (await out.ask(url, { read: room, code: true })).reply }))) {
      if (!reply || reply.status !== 200) { whole &&= Boolean(reply); continue; }
      if (isPage(reply)) continue;
      files += 1;
      bytes += reply.body.length;
      if (reply.body.length >= room - 4) whole = false;
      for (const more of resolved(await seen.add(reply.body, url.pathname, url.href), new URL('/', url).href)) if (ours(more) && !known.has(more.href)) { known.add(more.href); queue.push(more); }
    }
  }
  if (queue.length || seen.stopped) whole = false;
  if (!whole) n.missed(`We read ${files === 1 ? 'the first file' : `${files} files`} of your website’s code. There’s more that we didn’t reach.`);
  const beyond = all.filter((u) => near(u) && !ours(u));
  if (beyond.length) { whole = false; n.missed(`Some of your code is kept at ${beyond[0]!.hostname}. The line on your page only covers ${site.host}, so we didn’t read it. The record on your domain would cover both.`); }
  if (!files && !all.length) n.note('Your home page doesn’t send any code of its own, so there was only the page itself to read.');

  await seen.report(n, out, whole);
  return n.result({ leads: seen.leads(whole) });
}

class Reading {
  readonly #site: Site;
  readonly #keys = new Map<string, { place: string; what: string; service: string; severity: Severity }>();
  readonly #practice: Practice[] = [];
  readonly #versions = new Map<string, { library: Library; version: string }>();
  readonly #tables = new Set<string>();
  readonly #collections = new Set<string>();
  readonly #addresses = new Set<string>();
  #google = '';
  #gemini = '';
  #map: string | null = null;
  #supabase: { host: string; key: string } | null = null;
  #firebase: { project: string; key: string; database: string } | null = null;
  #publishable = '';
  /** One of the files had far more in it than any real one does, so we gave up partway through. */
  stopped = false;
  constructor(site: Site) { this.#site = site; }

  /** Takes in one file, and gives back the names of any others it mentions. */
  async add(code: string, place: string, href: string): Promise<string[]> {
    const c = readCode(code);
    this.stopped ||= !c.whole;
    for (const h of c.secrets) {
      const key = await this.#site.mark(h.value);
      if (!this.#keys.has(key)) this.#keys.set(key, { place, what: h.what, service: h.service, severity: h.severity });
    }
    if (c.google) this.#google ||= place;
    if (c.gemini) this.#gemini ||= place;
    this.#practice.push(...c.practice);
    for (const a of c.addresses) if (this.#addresses.size < 1000) this.#addresses.add(a);

    this.library(href);
    if (c.next) this.#versions.set(`next@${c.next}`, { library: LIBRARIES[0]!, version: c.next });
    for (const l of LIBRARIES) for (const b of l.inCode ? c.banners : []) { const m = l.inCode!.exec(b); const version = m?.[1] ?? m?.[2]; if (version) this.#versions.set(`${l.pkg}@${version}`, { library: l, version }); }
    const map = /\/\/[#@] sourceMappingURL=(?!data:)([^\s'"]+\.map)\s*$/.exec(code.slice(-400))?.[1];
    if (map && !this.#map) { try { this.#map = new URL(map, new URL(href, `https://${this.#site.host}/`)).href; } catch { /* Not an address. */ } }

    /* Where the data is kept, and what its parts are called. All of it is in the code because the browser needs it. */
    if (c.projects[0]) this.#supabase ??= { host: `${c.projects[0]}.supabase.co`, key: '' };
    for (const token of c.tokens) {
      const said = readToken(token);
      if (said?.role === 'anon' && /^[a-z0-9]{20}$/.test(said.ref ?? '')) this.#supabase = { host: `${said.ref!}.supabase.co`, key: token };
    }
    this.#publishable ||= c.publishable;
    for (const name of c.tables) if (this.#tables.size < 60) this.#tables.add(name);
    for (const name of c.collections) if (this.#collections.size < 40) this.#collections.add(name);
    const settings = code.indexOf('.firebaseapp.com');
    if (settings > 0 && !this.#firebase) {
      const near = code.slice(Math.max(0, settings - 500), settings + 500);
      const project = /\bprojectId["']?:\s*["'`]([a-z0-9-]{4,40})["'`]/.exec(near)?.[1];
      if (project) this.#firebase = { project, key: /\bapiKey["']?:\s*["'`](AIza[\w-]{30,45})["'`]/.exec(near)?.[1] ?? '', database: /\bdatabaseURL["']?:\s*["'`]https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:firebaseio\.com|firebasedatabase\.app))\/?["'`]/.exec(near)?.[1] ?? '' };
    }
    return c.later;
  }

  library(url: string) {
    for (const l of LIBRARIES) { const version = l.inUrl?.exec(url)?.[1]; if (version) this.#versions.set(`${l.pkg}@${version}`, { library: l, version }); }
  }

  leads(whole: boolean): Leads {
    if (this.#supabase && !this.#supabase.key) this.#supabase.key = this.#publishable;
    return {
      supabase: this.#supabase?.key ? { ...this.#supabase, tables: [...this.#tables] } : null,
      firebase: this.#firebase ? { ...this.#firebase, collections: [...this.#collections] } : null,
      whole,
    };
  }

  async report(n: Notes, out: Outside, whole: boolean) {
    // When some of the code went unread, a key we don't see again may still be in the part we missed.
    if (whole) n.looked('key-in-code', 'check-key', 'test-payments', 'test-signin');
    for (const [key, k] of this.#keys) n.problem('key-in-code', { key, place: k.place, more: [k.what, k.service], severity: k.severity });
    if (this.#gemini) n.problem('key-in-code', { key: 'gemini', place: this.#gemini, more: ['A Google Gemini key', 'Google'] });
    else if (this.#google) n.problem('check-key', { place: this.#google });

    if (whole) {
      // Many websites carry both and choose between them, so the practice one only counts when it's the only one.
      const only = (service: Practice['service']) => this.#practice.some((p) => p.service === service && !p.live) && !this.#practice.some((p) => p.service === service && p.live);
      for (const service of ['Stripe', 'Paystack'] as const) if (only(service)) n.problem('test-payments', { key: service.toLowerCase(), more: [service] });
      if (only('Clerk')) n.problem('test-signin', { more: ['Clerk'] });
    }
    n.found(fromAddresses([...this.#addresses], 'code'));

    const { host, domain, whole: everywhere } = this.#site;
    const kept = this.#map ? new URL(this.#map).hostname : '';
    const ours = this.#map && (plainHost(kept) === host || (everywhere && domainOf(kept) === domain)) ? this.#map : null;
    if (ours) {
      const { reply } = await out.ask(ours, { read: 200 });
      if (reply) n.looked('source-maps');
      if (reply?.status === 200 && /^\s*\{\s*"(?:version|file|sources|mappings)"/.test(reply.body)) n.problem('source-maps', { place: new URL(ours).pathname });
    } else if (whole) n.looked('source-maps');
    let sure = whole;
    await each([...this.#versions.values()].slice(0, 5), async ({ library, version }) => {
      const worst = await weaknesses(out, library.pkg, version);
      if (!worst) { sure = false; n.missed(`We couldn’t look up whether ${library.name} ${version} has known weaknesses.`); return; }
      n.looked(`old-code:${library.pkg}`);
      if (worst.count) n.problem('old-code', { key: library.pkg, place: library.name, more: [version, worst.fixed, String(worst.count)], severity: worst.level === 'CRITICAL' ? (library.pkg === 'next' ? 'critical' : 'high') : worst.level === 'HIGH' ? 'medium' : 'low' });
    });
    // An old library that isn't there any more counts as dealt with, but only if we saw everything.
    if (sure) n.looked('old-code');
  }
}

const LEVELS = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'];
type Weakness = { withdrawn?: string; database_specific?: { severity?: string }; affected?: { package?: { name?: string }; ranges?: { events?: { introduced?: string; fixed?: string }[] }[] }[] };
const numbers = (v: string) => v.split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
export const compare = (a: string, b: string) => { const [x, y] = [numbers(a), numbers(b)]; return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!; };

/** What's been published about this exact version, by the open list that the big code hosts share. */
export async function weaknesses(out: Outside, pkg: string, version: string): Promise<{ count: number; level: string; fixed: string } | null> {
  const { reply } = await out.ask('https://api.osv.dev/v1/query', { method: 'POST', json: { package: { name: pkg, ecosystem: 'npm' }, version }, read: 900_000 });
  const said = reply?.status === 200 ? readJson<{ vulns?: Weakness[] }>(reply.body || '{}') : null;
  if (!said) return null;
  const list = (said.vulns ?? []).filter((v) => !v.withdrawn);
  let level = 0;
  let fixed = '';
  for (const v of list) {
    level = Math.max(level, LEVELS.indexOf(v.database_specific?.severity ?? ''));
    // The first version after this one where it's mended. Taking the latest of those mends them all.
    const next = (v.affected ?? []).filter((a) => a.package?.name === pkg).flatMap((a) => a.ranges ?? []).flatMap((r) => r.events ?? []).map((e) => e.fixed).filter((f): f is string => Boolean(f) && compare(f!, version) > 0).toSorted(compare)[0];
    if (next && (!fixed || compare(next, fixed) > 0)) fixed = next;
  }
  return { count: list.length, level: LEVELS[level]!, fixed };
}
