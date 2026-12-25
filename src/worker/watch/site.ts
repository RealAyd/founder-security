import { parse } from 'tldts';
import { plainHost } from '../../shared/watch/address.ts';
import type { RuleId } from '../../shared/watch/rules.ts';
import type { Facts, Found, Leads, Problem, Severity, StepId, StepResult } from '../../shared/watch/types.ts';
import { together } from '../../shared/watch/results.ts';
import { RULES } from '../../shared/watch/rules.ts';
import { AGENT, type Outside, type Outcome, type Reply } from './outside.ts';

export type Site = {
  host: string;
  /** The part that's registered and paid for. */
  domain: string;
  /** The ending of an address that belongs to somebody else, such as lovable.app. */
  borrowed: string | null;
  /** Whether they've shown that the whole domain is theirs, or only this address. */
  whole: boolean;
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

/** Companies that lend out addresses under their own, and haven't put themselves on the public list of those. */
const LENDERS = new Set(`adalo.com appsmith.com beehiiv.com bigcartel.com bio.link canva.site cargo.site ck.page clickfunnels.com codesandbox.io company.site created.app dorik.io durable.co durablesites.com ecwid.com epizy.com format.com freshdesk.com
  ghost.io glide.page glideapp.io glitch.me godaddysites.com gradio.live great-site.net hashnode.dev heyboss.live hostinger.site hostingersite.com hostless.app hs-sites.com hubspotpagebuilder.com infinityfreeapp.com jimdofree.com jimdosite.com
  kinsta.cloud kinsta.page kit.com leap.new loca.lt medium.com mintlify.app modal.run mybigcommerce.com myclickfunnels.com mykajabi.com myportfolio.com mystrikingly.com nekoweb.org neocities.org pixieset.com podia.com potion.so read.cv retool.com
  rf.gd rocket.new rork.app shopifypreview.com site123.me smugmug.com softr.io squarespace.com stackblitz.io strikingly.com substack.com sumupstore.com super.site systeme.io teachable.com thinkific.com tilda.ws tumblr.com typeform.com ucraft.net
  v0.app v0.dev webador.co.uk webnode.com webnode.page weebly.com wordpress.com wpcomstaging.com wpengine.com zapier.app zendesk.com zyrosite.com`.split(/\s+/));

/** Nothing, when the name is only an ending that many websites share, such as co.uk or lovable.app. */
export function siteFor(host: string): Place | null {
  const { domain, isPrivate, publicSuffix } = parse(host, { allowPrivateDomains: true });
  if (!domain) return null;
  if (!LENDERS.has(domain)) return { host, domain, borrowed: isPrivate ? publicSuffix : null };
  const own = host.slice(0, -domain.length - 1).split('.').at(-1);
  return own ? { host, domain: `${own}.${domain}`, borrowed: domain } : null;
}

/** The names and tables that had this wrong with them last time. */
export const again = (site: Site, ...rules: RuleId[]) => (site.again ?? []).filter((p) => rules.includes(p.rule)).map((p) => p.key);

export const domainOf = (host: string) => siteFor(plainHost(host))?.domain ?? host;

/* ---------- Writing down what a step found ---------- */

/** Characters that hide, reorder or break up the words around them, and halves of ones that take up two places. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}]/gu;
/** Everything here came from somebody's website. It's kept short and in one piece, whatever they put in it. */
export const tidy = (text: string, most = 160) => {
  const t = text.replace(HIDDEN, ' ').replace(/\s+/g, ' ').trim();
  // Most emoji take up two places, and the cut can fall between them.
  return t.length > most ? `${t.slice(0, most - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : t;
};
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

/** The ways to reach a website, likeliest first. A few only answer with www. in front. */
const starts = (host: string) => [`https://${host}`, `http://${host}`, `https://www.${host}`];

/** What a website's robots.txt file asks of us by name, and of everybody. We read it each time, so a change works straight away. */
export const asks = (out: Outside, host: string) => out.once(`robots ${host}`, async () => {
  for (const start of starts(host)) {
    const { reply } = await out.visit(`${start}/robots.txt`, { stay: sameSite(host), read: 20_000, patience: 5000 });
    if (reply) return robots(reply.status === 200 && !isPage(reply) ? reply.body : '');
  }
  return robots('');
});
export function robots(text: string): { us: boolean; everyone: boolean } {
  const shut = new Map<string, boolean>();
  let names = new Set<string>();
  let naming = false;
  for (const line of text.slice(0, 20_000).split(/\r?\n/)) {
    const [, key = '', value = ''] = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line) ?? [];
    const what = key.toLowerCase();
    const said = value.trim().toLowerCase();
    if (what === 'user-agent') { if (!naming) names = new Set(); naming = true; if (said === '*' || said === AGENT.toLowerCase()) names.add(said); }
    else if (what) { naming = false; if ((what === 'disallow' && said === '/') || (what === 'allow' && /^\/?\*?$/.test(said))) for (const name of names) shut.set(name, what === 'disallow'); }
  }
  return { us: shut.get(AGENT.toLowerCase()) ?? false, everyone: shut.get('*') ?? false };
}

/** Enough for almost every home page. Some hide their pictures inside it and run to several megabytes. */
export const PAGE = 250_000;
export type Home = Outcome & { left?: URL; /** Where the website really is, with www. if it uses it. */ base: string; secure: boolean };

/** The home page at its real address. Used by everything that needs to know where the website is. */
export const home = (out: Outside, host: string): Promise<Home> => out.once(`home ${host}`, async () => {
  let last: Home | null = null;
  for (const start of starts(host)) {
    const { trail, ...seen } = await out.visit(`${start}/`, { stay: sameSite(host), read: PAGE });
    const at = seen.reply?.url ?? trail.at(-1)!;
    last = { ...seen, base: at.origin, secure: at.protocol === 'https:' };
    if (seen.reply) return last;
  }
  return last!;
});

/** Says why a deeper step can't go any further, or gives back the page. */
export function opened(h: Home, notes: Notes): Reply | null {
  if (h.left) notes.missed(`This address only sends people to ${h.left.hostname}. Add that as a website of its own, and we’ll check it there.`, true);
  else if (!h.reply) notes.missed('Your website didn’t answer us, so there was nothing to look at.', true);
  else if (turnedAway(h.reply)) notes.missed('Your website turned our checker away before we could look. That’s often its protection doing its job. If you’d like us to see behind it, ask whoever runs your protection to let FounderSecurityCheck in.', true);
  else return h.reply;
  return null;
}
