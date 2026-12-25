import { LEVELS, MEDIUM, URGENT } from '../levels.ts';

export const AREAS = {
  ownership: { label: 'Digital ownership', short: 'who controls your accounts, code and data' },
  credentials: { label: 'Credential management', short: 'where passwords and keys are kept' },
  authentication: { label: 'Authentication', short: 'how hard it is for someone else to sign in as you' },
  developer: { label: 'Developer access', short: 'who else can get in, and whether you can stop them' },
  application: { label: 'Application security', short: 'whether the application itself is safe' },
  continuity: { label: 'Business continuity', short: 'whether you could keep going after a loss' },
} as const;
export type AreaId = keyof typeof AREAS;
export const AREA_IDS = Object.keys(AREAS) as AreaId[];

export const EFFORTS = {
  minutes: 'Usually under 30 minutes',
  hours: 'Usually an hour or two',
  days: 'A few days, mostly waiting for other people',
} as const;
export type Effort = keyof typeof EFFORTS;

export type Answer = 'yes' | 'no' | 'unsure';

/** What we can offer when someone would rather not do it alone. */
export type HelpOffer = 'essentials' | 'secure' | 'review' | 'quote';

export type Context = {
  builtBy: 'me' | 'developer' | 'cofounder' | 'not_built';
  people: ('cofounder' | 'developer' | 'employees')[];
  live: boolean;
  payments: boolean;
  mobile: boolean;
};

export const EMPTY_CONTEXT: Context = { builtBy: 'me', people: [], live: false, payments: false, mobile: false };

export type Question = {
  id: string;
  area: AreaId;
  ask: string;
  hint?: string;
  /** The answer that needs no action. */
  good: 'yes' | 'no';
  /** 0 to 100. How much is at stake if this is wrong. 80 and over can cost the business its accounts or customer data. */
  weight: number;
  when?: (ctx: Context) => boolean;
  /** Said when this is in order. */
  ok: string;
  gap: {
    /** An instruction, used as the task title. */
    title: string;
    problem: string;
    unsure: string;
    why: string;
    steps: string[];
    effort: Effort;
    help: HelpOffer;
  };
};

/** From best to worst: good, improve, attention. The other two say we cannot tell. */
export type Status = 'good' | 'improve' | 'attention' | 'unverified' | 'not_asked';
export const STATUS: Record<Status, { label: string; meaning: string }> = {
  good: { label: 'Good', meaning: 'Your answers show nothing that needs action.' },
  improve: { label: LEVELS.medium, meaning: 'There is something to put right or confirm, but nothing that could stop the business on its own.' },
  attention: { label: LEVELS.high, meaning: 'At least one gap could cost you access, money or customer data. Start here.' },
  unverified: { label: 'Unverified', meaning: 'Answers alone cannot show whether this is safe. It needs a technical review.' },
  not_asked: { label: 'Not covered', meaning: 'This check did not ask about it.' },
};

/**
 * What to show for an area. With something to do, it's how serious the worst of it is, in the same
 * four words as everything else. `worst` is the highest score among what's open there.
 */
export function standing(status: Status, worst: number): { tone: Status; word: string } {
  if (status === 'attention') return { tone: 'attention', word: LEVELS[worst >= URGENT ? 'critical' : 'high'] };
  if (status === 'improve') return worst >= MEDIUM ? { tone: 'improve', word: LEVELS.medium } : { tone: 'unverified', word: LEVELS.low };
  return { tone: status, word: STATUS[status].label };
}

export type Gap = { question: Question; certainty: 'confirmed' | 'unsure'; priority: number };
export type AreaResult = { area: AreaId; status: Status; summary: string; gaps: Gap[]; answered: number };
export type Result = { areas: AreaResult[]; gaps: Gap[]; top: Gap[]; strengths: Question[]; answered: number };
