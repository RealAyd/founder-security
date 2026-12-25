import type { AreaId, Effort } from '../assessment/types.ts';
import type { CategoryId } from '../catalogue/categories.ts';
import type { SEVERITIES } from '../model.ts';
import type { RuleId } from './rules.ts';

/**
 * What the website check looks at, in the order it does it. The first two are what any visitor
 * or mail server sees already. The others wait until somebody has proved the website is theirs.
 */
export const STEPS = {
  records: { label: 'Domain and email records', doing: 'Reading the public records for your domain and email', covers: 'When your domain runs out, whether it can be moved away from you, and whether anyone can send email that looks like yours', proof: false },
  front: { label: 'Your home page', doing: 'Opening your home page, as a visitor would', covers: 'Whether it opens, whether the connection is protected, what’s out of date and what was never finished', proof: false },
  doors: { label: 'Files left open', doing: 'Trying the doors that are most often left open', covers: 'Settings files, backups, copies of your database and admin tools that anyone could open', proof: true },
  scripts: { label: 'Keys in your code', doing: 'Reading the code your website sends to every visitor', covers: 'Secret keys that shouldn’t be there, test payments, and old code with known weaknesses', proof: true },
  data: { label: 'Your database', doing: 'Asking your database what it shows to strangers', covers: 'Whether somebody who isn’t signed in can read your customers’ records, in Supabase or Firebase', proof: true },
  addresses: { label: 'Other addresses', doing: 'Looking for other addresses under your domain', covers: 'Test copies, forgotten sites and addresses that somebody else could take over', proof: true },
  links: { label: 'Pages and links', doing: 'Following the links on your home page', covers: 'Pages and pictures that don’t open', proof: true },
} as const;
export type StepId = keyof typeof STEPS;
export const STEP_IDS = Object.keys(STEPS) as StepId[];
export const PUBLIC_STEPS = STEP_IDS.filter((s) => !STEPS[s].proof);
export const DEEPER_STEPS = STEP_IDS.filter((s) => STEPS[s].proof);
/** Side by side where they don't need each other. Reading the code has to come before asking the database it leads to. */
const LANES: StepId[][] = [['records'], ['front'], ['doors', 'scripts', 'data', 'links'], ['addresses']];
export const lanesOf = (steps: readonly StepId[]): StepId[][] => LANES.map((lane) => lane.filter((s) => steps.includes(s))).filter((lane) => lane.length > 0);
/** What has to be looked at to see whether something's been put right. */
export const toSeeAgain = (step: StepId): StepId[] => (step === 'data' ? ['scripts', 'data'] : [step]);

export const GROUPS = {
  open: { label: 'Open doors', meaning: 'Ways in, or things a stranger can already see.' },
  undone: { label: 'Left undone', meaning: 'Protection that was never switched on, and work that was never finished.' },
  broken: { label: 'Broken', meaning: 'Things that don’t work for your visitors, or for you.' },
} as const;
export type GroupId = keyof typeof GROUPS;

export type Severity = keyof typeof SEVERITIES;
export const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/**
 * Something wrong, as the checker reports it. It carries no words of ours, only the rule and what was seen:
 * the words come from rules.ts, so better ones reach a problem that was found last month.
 */
export type Problem = {
  rule: RuleId;
  /** Tells two problems of the same kind apart, such as two open files. */
  key: string;
  severity: Severity;
  /** Where it is: an address, a path, a table. */
  place: string;
  /** Anything else the rule's words need. Never the value of a secret, and never what a file or a record says. */
  more: string[];
};

export type Rule = {
  step: StepId;
  group: GroupId;
  severity: Severity;
  area: AreaId;
  effort: Effort;
  title: (p: Seen, host: string) => string;
  why: (p: Seen, host: string) => string;
  fix: (p: Seen, host: string) => string[];
  /** Something to paste into Lovable, Cursor or another tool that can make the change. */
  ask?: (p: Seen, host: string) => string;
};
export type Seen = Pick<Problem, 'place' | 'more'>;

/** How we know a business uses a service. */
export const HOW = {
  registrar: 'Your domain is registered there',
  records: 'It keeps your domain’s records',
  mail: 'It handles your email',
  named: 'Named in your domain’s records',
  serves: 'It serves your website',
  page: 'Your home page uses it',
  link: 'Your home page links to it',
  code: 'Named in your website’s code',
} as const;
/** An account the business seems to have. `id` is its place in our list of services, when it has one. */
export type Found = { id: string | null; name: string; category: CategoryId; how: keyof typeof HOW };

export const ADDRESS_STATE = {
  open: 'Opens for anyone',
  closed: 'Asks who you are',
  moved: 'Sends people somewhere else',
  dead: 'Doesn’t open',
  abandoned: 'Points at something that’s gone',
} as const;
export type Address = { name: string; state: keyof typeof ADDRESS_STATE };

/** What reading the site's own code tells us about where its data is kept, for the step that asks the database. */
export type Leads = {
  supabase: { host: string; key: string; tables: string[] } | null;
  firebase: { project: string; key: string; database: string; collections: string[] } | null;
  /** All of the code was read, so if there's no database in it, the website doesn't use one of these. */
  whole: boolean;
};

export type Facts = {
  /** Where this address sends people, when it doesn't show them a website of its own. Empty when it does. */
  movedTo?: string;
  registrar?: string;
  expiresOn?: string;
  nameservers?: string[];
  mail?: string[];
  /** Every name under the domain that has a certificate, when we could read the whole list. Only used to notice a new one. */
  names?: string[];
};

export type StepResult = {
  step: StepId;
  /** "partly" when something couldn't be looked at, and "couldnt" when nothing could. The notes say why. */
  outcome: 'done' | 'partly' | 'couldnt';
  problems: Problem[];
  /**
   * What this step was really able to look at: a rule, or one problem as rule:key. Only these can be marked
   * as fixed when the problem isn't seen again. Not being able to look isn't the same as it being gone.
   */
  checked: string[];
  notes: string[];
  found: Found[];
  facts: Facts;
  addresses?: Address[];
  leads?: Leads;
};

/** What's kept about a step after it has run. */
export type StepRecord = {
  at: string;
  outcome: StepResult['outcome'];
  notes: string[];
  /** Something looked wrong once that can right itself, such as a website not answering. We look again before we say so. */
  unsure?: true;
};

export type Website = {
  id: string;
  host: string;
  /** The part that's registered and paid for: example.co.uk, for www.shop.example.co.uk. */
  domain: string;
  /** The address belongs to somebody else, such as lovable.app, so it has no records of its own. */
  borrowed: boolean;
  /** What the owner puts on the website to show it's theirs. */
  code: string;
  proof: 'dns' | 'page' | null;
  provedAt: string | null;
  steps: Partial<Record<StepId, StepRecord>>;
  found: Found[];
  addresses: Address[];
  facts: Omit<Facts, 'names'>;
  /** Whether we look every day. */
  watch: boolean;
  createdAt: string;
};
/** All of them once the website is proved to be theirs. Until then, only what any visitor could see. */
export const stepsFor = (w: Pick<Website, 'proof'>): StepId[] => (w.proof ? STEP_IDS : PUBLIC_STEPS);

export type SiteProblem = Problem & {
  id: string;
  websiteId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  fixedAt: string | null;
  acceptedAt: string | null;
  acceptedBy: string | null;
  acceptedNote: string;
};
/** Still there, and nobody has said to leave it. */
export const needsDoing = (p: SiteProblem) => !p.fixedAt && !p.acceptedAt;
