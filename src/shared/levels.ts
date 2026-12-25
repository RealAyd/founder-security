/**
 * One ladder for how serious something is, wherever it's shown: a problem on a
 * website, a task, a leak, a finding. An area or an account shows the worst
 * thing in it. Nothing else in the product gets words of its own for this.
 */
export const LEVELS = { critical: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' } as const;
export type Level = keyof typeof LEVELS;
export const LEVEL_ORDER: Record<Level, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/**
 * Tasks and gaps are scored out of 100. At HIGH or above, something could cost
 * the business its accounts, money or customer data. At URGENT it can't wait.
 */
export const URGENT = 93;
export const HIGH = 80;
export const MEDIUM = 60;
export const levelOf = (score: number): Level => (score >= URGENT ? 'critical' : score >= HIGH ? 'high' : score >= MEDIUM ? 'medium' : 'low');

/** "2 urgent and 5 high", leaving out whichever there are none of. Empty when there are neither. */
export function pressing(scores: readonly number[]): string {
  const urgent = scores.filter((s) => s >= URGENT).length;
  const high = scores.filter((s) => s >= HIGH && s < URGENT).length;
  return [urgent && `${urgent} urgent`, high && `${high} high`].filter(Boolean).join(' and ');
}
