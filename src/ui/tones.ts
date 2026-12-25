import { STATUS, type Status } from '../shared/assessment/types.ts';
import { FINDING_STATUS, RECOVERY, SEVERITIES, TWO_STEP } from '../shared/model.ts';
import { READINESS } from '../shared/recovery.ts';
import { ASSET_STATE, type AssetStanding, type ReviewState } from '../shared/tasks.ts';

/** Good, needs work, urgent, can't tell, or not asked. Every status in the product is one of these five. */
export type Tone = Status;

export const SEVERITY_TONE: Record<keyof typeof SEVERITIES, Tone> = { critical: 'attention', high: 'attention', medium: 'improve', low: 'unverified' };
export const READINESS_TONE: Record<keyof typeof READINESS, Tone> = { ready: 'good', not_ready: 'attention', unsure: 'unverified', unanswered: 'not_asked' };
export const TWO_STEP_TONE: Record<keyof typeof TWO_STEP, Tone> = { on: 'good', off: 'attention', unknown: 'unverified', not_offered: 'not_asked' };
export const RECOVERY_TONE: Record<keyof typeof RECOVERY, Tone> = { ready: 'good', not_ready: 'improve', unknown: 'unverified' };
export const REVIEW_TONE: Record<ReviewState, Tone> = { none: 'not_asked', current: 'good', due: 'improve', outstanding: 'attention' };
export const ASSET_TONE: Record<keyof typeof ASSET_STATE, Tone> = { action: 'attention', confirm: 'unverified', ok: 'good' };
/** An account with something to do wears the shape of the worst of it. One that's been left as it is isn't good news, or bad. */
export const standingTone = (kind: AssetStanding['kind']): Tone => (kind === 'left' ? 'not_asked' : kind === 'confirm' ? 'unverified' : kind === 'ok' ? 'good' : SEVERITY_TONE[kind]);

const WORDS = new Map<string, Tone>([
  ...(Object.keys(STATUS) as Status[]).map((k) => [STATUS[k].label, k] as const),
  ...(Object.keys(SEVERITIES) as (keyof typeof SEVERITIES)[]).map((k) => [SEVERITIES[k], SEVERITY_TONE[k]] as const),
  ...(Object.keys(READINESS) as (keyof typeof READINESS)[]).map((k) => [READINESS[k], READINESS_TONE[k]] as const),
  ...(Object.keys(ASSET_STATE) as (keyof typeof ASSET_STATE)[]).map((k) => [ASSET_STATE[k], ASSET_TONE[k]] as const),
  [TWO_STEP.on, 'good'], [TWO_STEP.off, 'attention'], [RECOVERY.not_ready, 'improve'],
  [FINDING_STATUS.verified, 'good'], ['Left as it is', 'not_asked'],
]);

/** Reports carry status words, not codes. This gives the word its shape and colour, on screen and in the PDF. */
export const toneOf = (word: string): Tone | undefined => WORDS.get(word);
