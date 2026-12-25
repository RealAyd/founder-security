import { plural } from '../dates.ts';
import { ruleOf } from './rules.ts';
import { type Found, GROUPS, type GroupId, type HOW, type Problem, SEVERITY_ORDER, type StepId, type StepResult } from './types.ts';

export const worstFirst = <P extends Problem>(problems: readonly P[]): P[] => [...problems].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
export const ofStep = <P extends Problem>(problems: readonly P[], step: StepId): P[] => problems.filter((p) => ruleOf(p).step === step);
/** What was found, under the three headings, leaving out any that are empty. */
export const grouped = <P extends Problem>(problems: readonly P[]) =>
  (Object.keys(GROUPS) as GroupId[]).map((id) => ({ id, ...GROUPS[id], problems: worstFirst(problems.filter((p) => ruleOf(p).group === id)) })).filter((g) => g.problems.length > 0);

/** One line for each service, keeping the strongest reason we had for naming it. */
const STRENGTH: (keyof typeof HOW)[] = ['registrar', 'mail', 'serves', 'records', 'code', 'page', 'named', 'link'];
export function together(...lists: Found[][]): Found[] {
  const kept = new Map<string, Found>();
  for (const f of lists.flat().sort((a, b) => STRENGTH.indexOf(a.how) - STRENGTH.indexOf(b.how))) { const key = f.id ?? f.name.toLowerCase(); if (!kept.has(key)) kept.set(key, f); }
  return [...kept.values()].slice(0, 60);
}

/** The seven things we look at are drawn as doors. A shut one means we found nothing, which isn't the same as there being nothing. */
export type DoorState = 'waiting' | 'trying' | 'shut' | 'ajar' | 'open' | 'unknown';
export type DoorTone = 'good' | 'improve' | 'attention' | 'unverified' | 'not_asked';
export function doorOf(outcome: StepResult['outcome'] | undefined, problems: readonly Problem[]): { state: DoorState; tone: DoorTone; words: string } {
  if (!outcome) return { state: 'waiting', tone: 'not_asked', words: 'Not looked at yet' };
  if (problems.length) {
    const open = problems.some((p) => SEVERITY_ORDER[p.severity] < 2);
    return { state: open ? 'open' : 'ajar', tone: open ? 'attention' : 'improve', words: `${plural(problems.length, 'thing')} found` };
  }
  if (outcome === 'couldnt') return { state: 'unknown', tone: 'unverified', words: 'We couldn’t look' };
  return outcome === 'done' ? { state: 'shut', tone: 'good', words: 'Nothing found' } : { state: 'shut', tone: 'unverified', words: 'Nothing found, but we couldn’t see all of it' };
}

export const headline = (problems: readonly Problem[]) => (problems.length ? `We found ${plural(problems.length, 'thing')} to put right` : 'We didn’t find anything to put right');
/** Which of them can't wait, in a sentence. */
export function urgency(problems: readonly Problem[]): string {
  const [today, soon] = (['critical', 'high'] as const).map((s) => problems.filter((p) => p.severity === s).length) as [number, number];
  if (today) return `${today === 1 ? 'One of them needs' : `${today} of them need`} doing today.`;
  if (soon) return `Start with the ${soon === 1 ? 'one' : soon} marked high.`;
  return problems.length ? 'None of them is urgent.' : '';
}

/** True of every check, however well it goes. */
export const LIMITS = [
  'Anything behind a sign-in. We never sign in, guess a password or send a form.',
  'The rules inside your own application, such as whether one customer can open another’s order.',
  'What’s going on inside your hosting, payment and email accounts.',
  'Weaknesses nobody has written down yet, and unusual ones we don’t look for.',
];
export const NOT_PROOF = 'We only see what shows from outside, on the day we look. Finding nothing isn’t the same as being secure.';
