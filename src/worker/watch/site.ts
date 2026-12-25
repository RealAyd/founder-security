import { parse } from 'tldts';
import { plainHost } from '../../shared/watch/address.ts';
import type { RuleId } from '../../shared/watch/rules.ts';
import type { Facts, Found, Leads, Problem, Severity, StepId, StepResult } from '../../shared/watch/types.ts';
import { together } from '../../shared/watch/results.ts';
import { RULES } from '../../shared/watch/rules.ts';
import type { Outside, Outcome, Reply } from './outside.ts';

export type Site = {
  host: string;
  /** The part that's registered and paid for. */
  domain: string;
  /** The ending of an address that belongs to somebody else, such as lovable.app. */
  borrowed: string | null;
  /** What we saw last time, and the owner was happy with. */
  before?: Facts;
  /** What was wrong last time. An address or a table is looked at again even when nothing mentions it any more, or we'd never know it was put right. */
  again?: Pick<Problem, 'rule' | 'key'>[];
  /** Where the data is kept, from reading the code. Nothing, when the code couldn't be read. */
  leads?: Leads | null;
  /** Turns a secret into a short mark, so we can tell next time whether it's the same one, without keeping it. */
  mark: (secret: string) => Promise<string>;
};
/** Where a website sits, before anything is known about who's asking. */
type Place = Pick<Site, 'host' | 'domain' | 'borrowed'>;

/** Companies that lend out addresses under their own, and aren't in the public list of them. */
const LENDERS = ['hostless.app', 'squarespace.com', 'wordpress.com', 'glide.page'];

/** Nothing, when the name is only an ending that many websites share, such as co.uk or lovable.app. */
export function siteFor(host: string): Place | null {
  const lender = LENDERS.find((l) => host === l || host.endsWith(`.${l}`));
  if (lender) {
    const own = host.slice(0, -lender.length - 1).split('.').at(-1);
    return own ? { host, domain: `${own}.${lender}`, borrowed: lender } : null;
  }
  const p = parse(host, { allowPrivateDomains: true });
  return p.domain ? { host, domain: p.domain, borrowed: p.isPrivate ? p.publicSuffix : null } : null;
}

/** The names and tables that had this wrong with them last time. */
export const again = (site: Site, ...rules: RuleId[]) => (site.again ?? []).filter((p) => rules.includes(p.rule)).map((p) => p.key);

export const domainOf = (host: string) => siteFor(plainHost(host))?.domain ?? host;

/* ---------- Writing down what a step found ---------- */

/** Characters that hide, reorder or break up the words around them. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}]/gu;
/** Everything here came from somebody's website. It's kept short and in one piece, whatever they put in it. */
export const tidy = (text: string, most = 160) => { const t = text.replace(HIDDEN, ' ').replace(/\s+/g, ' ').trim(); return t.length > most ? `${t.slice(0, most - 1)}…` : t; };
const MOST = 40;

export class Notes {
  readonly #step: StepId;
  readonly #problems: Problem[] = [];
  readonly #checked = new Set<string>();
  readonly #notes = new Set<string>();
  readonly #found: Found[][] = [];
  #outcome: StepResult['outcome'] = 'done';
  facts: Facts = {};
  constructor(step: StepId) { this.#step = step; }

  /** This rule was looked at properly, whether or not anything was wrong. With a key, only that one was. */
  looked(...rules: (RuleId | `${RuleId}:${string}`)[]) { for (const r of rules) this.#checked.add(r); return this; }
  problem(rule: RuleId, { key = '', severity = RULES[rule].severity, place = '', more = [] }: { key?: string; severity?: Severity; place?: string; more?: string[] } = {}) {
    const p: Problem = { rule, key: tidy(key, 200), severity, place: tidy(place), more: more.slice(0, 20).map((m) => tidy(m)) };
    if (this.#problems.length < MOST && !this.#problems.some((x) => x.rule === rule && x.key === p.key)) this.#problems.push(p);
    return this.looked(key ? `${rule}:${p.key}` : rule);
  }
  /** Something we couldn't look at, and why, in a sentence. */
  missed(why: string, all = false) { this.#notes.add(why); this.#outcome = all ? 'couldnt' : this.#outcome === 'couldnt' ? 'couldnt' : 'partly'; return this; }
  /** Worth saying, and nothing was missed. */
  note(text: string) { this.#notes.add(text); return this; }
  found(...lists: Found[][]) { this.#found.push(...lists); return this; }

  result(extra: Pick<StepResult, 'addresses' | 'leads'> = {}): StepResult {
    return { step: this.#step, outcome: this.#outcome, problems: this.#problems, checked: [...this.#checked], notes: [...this.#notes].slice(0, 12).map((n) => tidy(n, 400)), found: together(...this.#found).map((f) => ({ ...f, name: tidy(f.name, 60) })), facts: this.facts, ...extra };
  }
}

/* ---------- Opening the website ---------- */

export const sameSite = (host: string) => (other: string) => plainHost(other) === host;
export const isPage = (r: Reply) => /\b(?:text\/html|application\/xhtml)/i.test(r.headers.get('content-type') ?? '');

/** The website answered, but only to say it doesn't want us, or wants to know who we are. */
export const turnedAway = (r: Reply) => r.status === 401 || r.status === 403 || r.status === 429 || r.headers.has('cf-mitigated') || r.headers.has('x-vercel-mitigated')
  || (r.status === 503 && /captcha|challenge|checking your browser/i.test(r.body));

export type Home = Outcome & { left?: URL; /** Where the website really is, with www. if it uses it. */ base: string; secure: boolean };

/** The home page at its real address. Used by every step that needs to know where the website is. */
export async function home(out: Outside, site: Site, read: number): Promise<Home> {
  const stay = sameSite(site.host);
  let last: Home | null = null;
  for (const start of [`https://${site.host}/`, `http://${site.host}/`]) {
    const { trail, ...seen } = await out.visit(start, { stay, read });
    const at = seen.reply?.url ?? trail.at(-1)!;
    last = { ...seen, base: at.origin, secure: at.protocol === 'https:' };
    if (seen.reply) return last;
  }
  return last!;
}

/** Says why a deeper step can't go any further, or gives back the page. */
export function opened(h: Home, notes: Notes): Reply | null {
  if (h.left) notes.missed(`This address only sends people to ${h.left.hostname}. Add that as a website of its own, and we’ll check it there.`, true);
  else if (!h.reply) notes.missed('Your website didn’t answer us, so there was nothing to look at.', true);
  else if (turnedAway(h.reply)) notes.missed('Your website turned our checker away before we could look. That’s often its protection doing its job. If you’d like us to see behind it, ask whoever runs your protection to let FounderSecurityCheck in.', true);
  else return h.reply;
  return null;
}
