import { Buffer } from 'node:buffer';
import { isPublicName } from '../../shared/watch/address.ts';
import { type AppEnv, isLocal } from '../env.ts';

/**
 * Every request the website check sends goes through here, so its rules are kept in one place:
 * it only ever reads, it says who it is, it can't be pointed at a private network, it stops at
 * a set number of requests, and it never takes more than it needs of an answer.
 */

/** Cloudflare's free plan allows 50 requests to other places in one run. The paid plan allows 10,000, but nobody's website should get that from us. */
export const REQUESTS = 44;
const PATIENCE = 8000;
const HOPS = 4;

export type Failure =
  /** The name doesn't lead anywhere. */
  | 'address'
  /** The secure connection can't be trusted. */
  | 'certificate'
  /** Nothing answered, or not in time. */
  | 'silent'
  /** We've used up what we allow ourselves. */
  | 'spent'
  /** It leads somewhere we don't go. */
  | 'refused';
export type Reply = { url: URL; status: number; headers: Headers; body: string; cookies: string[] };
export type Outcome = { reply: Reply; why?: undefined } | { reply?: undefined; why: Failure };
type Ask = { method?: 'GET' | 'HEAD' | 'POST'; headers?: Record<string, string>; json?: unknown; /** The most we read of the answer, in bytes. Nothing at all, unless it's asked for. */ read?: number; /** For code, where only plain letters matter. It's ten times quicker than working out the accents. */ code?: true; patience?: number };

/** What Cloudflare answers with when it couldn't get through to the other side. */
const COULDNT: Record<number, Failure> = { 520: 'silent', 521: 'silent', 522: 'silent', 523: 'silent', 524: 'silent', 525: 'certificate', 526: 'certificate', 527: 'silent' };

/** Who we say we are. The live copy adds the page that explains what we do and how to turn us away. */
export const AGENT = 'FounderSecurityCheck';
const agent = (env: AppEnv) => `Mozilla/5.0 (compatible; ${AGENT}/1.0${env.APP_ENV === 'production' ? `; +${env.APP_ORIGIN}/our-checker` : ''})`;

export class Outside {
  #left: number;
  readonly #env: AppEnv;
  readonly #answers = new Map<string, Promise<unknown>>();

  constructor(env: AppEnv, requests = REQUESTS) {
    this.#env = env;
    this.#left = requests;
  }
  get left() { return this.#left; }
  /** Lets us read the public list of certificates more than a few times an hour. */
  get certificateKey() { return this.#env.CERTSPOTTER_API_KEY; }

  /** One request. A redirect is handed back, not followed. */
  async ask(address: string | URL, { method = 'GET', headers = {}, json, read = 0, code, patience = PATIENCE }: Ask = {}): Promise<Outcome> {
    let url: URL;
    try { url = new URL(address); } catch { return { why: 'refused' }; }
    if (!allowed(url)) return { why: 'refused' };
    if (this.#left < 1) return { why: 'spent' };
    this.#left -= 1;
    // Tests, and only tests, send everything to a pretend internet on the same computer.
    const to = isLocal(this.#env) && this.#env.OUTSIDE ? `${this.#env.OUTSIDE}/${encodeURIComponent(url.href)}` : url.href;
    try {
      const response = await fetch(to, {
        method, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(patience),
        headers: { 'user-agent': agent(this.#env), 'accept-language': 'en-GB,en;q=0.8', ...(json === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
        ...(json === undefined ? {} : { body: JSON.stringify(json) }),
      });
      const failure = response.status === 530 || COULDNT[response.status];
      if (failure) {
        const said = await take(response, 2000);
        // 530 covers several things. Only "error 1016" means the name has no address.
        return { why: failure === true ? (/\b1016\b/.test(said) ? 'address' : 'refused') : failure };
      }
      const cookies = response.headers.getSetCookie();
      return { reply: { url, status: response.status, headers: response.headers, body: method === 'HEAD' ? '' : await take(response, read, code), cookies } };
    } catch {
      return { why: 'silent' };
    }
  }

  /**
   * Opens a page the way a browser does, following it when it moves. `stay` decides which other names it may
   * follow it to. When it moves somewhere else, we stop, and say where it wanted to send us.
   */
  async visit(address: string | URL, { stay, ...ask }: Ask & { stay: (host: string) => boolean }): Promise<Outcome & { trail: URL[]; left?: URL }> {
    let url = new URL(address);
    const trail: URL[] = [];
    for (let hop = 0; hop <= HOPS; hop += 1) {
      trail.push(url);
      if (!allowed(url)) return { why: 'refused', trail };
      const known = await this.name(url.hostname, 'A');
      if (known.answers.some(isPrivate)) return { why: 'refused', trail };
      const outcome = await this.ask(url, { ...ask, headers: { accept: 'text/html,application/xhtml+xml,*/*;q=0.8', ...ask.headers } });
      if (!outcome.reply) return { ...outcome, trail };
      const next = redirect(outcome.reply);
      if (!next) return { ...outcome, trail };
      if (!allowed(next) || !stay(next.hostname)) return { ...outcome, trail, left: next };
      if (trail.some((t) => t.href === next.href)) return { why: 'silent', trail };
      url = next;
    }
    return { why: 'silent', trail };
  }

  /** Something several parts of one run need to know, and only one of them has to go and find out. */
  once<T>(what: string, find: () => Promise<T>): Promise<T> {
    let answer = this.#answers.get(what) as Promise<T> | undefined;
    if (!answer) { answer = find(); this.#answers.set(what, answer); }
    return answer;
  }

  /** What the internet's address book says about a name. */
  name(name: string, type: RecordType): Promise<Records> {
    return this.once(`${type} ${name}`, () => this.#lookUp(name, type));
  }

  async #lookUp(name: string, type: RecordType): Promise<Records> {
    for (const book of ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve']) {
      const { reply } = await this.ask(`${book}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' }, read: 65_536, patience: 5000 });
      const said = reply?.status === 200 ? readJson<{ Status?: number; Answer?: { type?: number; data?: string }[] }>(reply.body) : null;
      if (!said || (said.Status !== 0 && said.Status !== 3)) continue;
      const records = (said.Answer ?? []).filter((a) => typeof a.data === 'string');
      return {
        known: true, exists: said.Status === 0,
        answers: records.filter((a) => a.type === TYPES[type]).map((a) => (type === 'TXT' ? unquote(a.data!) : a.data!.replace(/\.$/, '').toLowerCase())).slice(0, 60),
        alias: type === 'CNAME' ? [] : records.filter((a) => a.type === TYPES.CNAME).map((a) => a.data!.replace(/\.$/, '').toLowerCase()),
      };
    }
    return { known: false, exists: false, answers: [], alias: [] };
  }
}

const TYPES = { A: 1, NS: 2, CNAME: 5, MX: 15, TXT: 16, AAAA: 28 } as const;
export type RecordType = keyof typeof TYPES;
/** `known` is false when neither service could tell us. That's not the same as there being nothing. */
export type Records = { known: boolean; exists: boolean; answers: string[]; alias: string[] };

/** Long text records arrive in pieces, each in its own quotes. One piece follows straight after another, so it stops at the first that doesn't. */
const unquote = (data: string) => (data.startsWith('"') ? [...data.matchAll(/\s*"((?:[^"\\]|\\.)*)"/gy)].map((m) => m[1]!.replace(/\\(.)/g, '$1')).join('') : data).slice(0, 4000);

/** Ordinary web addresses with an ordinary name. No numbers, no private names, no unusual ports, no passwords in them. */
function allowed(url: URL): boolean {
  return (url.protocol === 'https:' || url.protocol === 'http:') && !url.port && !url.username && !url.password && isPublicName(url.hostname.replace(/\.$/, ''));
}

/** Addresses inside a building, a data centre or the same computer. A public name can be made to point at one. */
export function isPrivate(ip: string): boolean {
  if (ip.includes(':')) return /^(?:::1?$|f[cd]|fe[89ab]|::ffff:|64:ff9b:)/i.test(ip);
  const [a = 0, b = 0, c = 0] = ip.split('.').map(Number);
  // Only two small parts of 192.0 are set aside. Real websites live in the rest of it, WordPress.com's among them.
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) || (a === 198 && (b === 18 || b === 19));
}

function redirect(reply: Reply): URL | null {
  const to = reply.status >= 300 && reply.status < 400 ? reply.headers.get('location') : null;
  if (!to) return null;
  try { return new URL(to, reply.url); } catch { return null; }
}

/** Reads no more than it was asked for, then hangs up. */
async function take(response: Response, most: number, code = false): Promise<string> {
  if (!response.body) return '';
  if (most < 1) { await response.body.cancel().catch(() => {}); return ''; }
  const reader = response.body.getReader();
  const words = new TextDecoder();
  let text = '';
  let size = 0;
  while (size < most) {
    const { done, value } = await reader.read();
    if (done) return text + words.decode();
    const piece = value.byteLength > most - size ? value.subarray(0, most - size) : value;
    size += piece.byteLength;
    text += code ? Buffer.from(piece.buffer, piece.byteOffset, piece.byteLength).toString('latin1') : words.decode(piece, { stream: true });
  }
  await reader.cancel().catch(() => {});
  return text;
}

export function readJson<T>(text: string): T | null {
  try { return JSON.parse(text) as T; } catch { return null; }
}

/** Runs a few at a time, in order. Six is as many as a Worker may have open at once. */
export async function each<T, R>(items: readonly T[], work: (item: T) => Promise<R>, atOnce = 6): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, async () => {
    while (next < items.length) { const i = next; next += 1; out[i] = await work(items[i]!); }
  }));
  return out;
}
