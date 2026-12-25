import { cleanTicks, type Ticks } from '../shared/personal/parts.ts';

/**
 * Which steps of the personal check somebody has finished, when they've no account. Only the ids of the steps are kept,
 * in this browser and nowhere else. What they typed and what they found are never saved at all.
 */
const KEY = 'founder-security:personal';

export function readTicks(): Ticks {
  try { return cleanTicks(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return {}; }
}
export function saveTicks(ticks: Ticks): void {
  try { if (Object.keys(ticks).length) localStorage.setItem(KEY, JSON.stringify(ticks)); else localStorage.removeItem(KEY); } catch { /* It still works. It just won't be there next time. */ }
}
export const forgetTicks = () => saveTicks({});
