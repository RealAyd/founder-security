import { cleanAnswers, type Answers } from '../shared/assessment/engine.ts';
import { CHECKS, type CheckId } from '../shared/assessment/checks.ts';
import type { Context } from '../shared/assessment/types.ts';

/**
 * Answers to the free checks stay in this browser. They reach our server only if
 * the visitor makes an account and chooses to bring them along.
 */
const KEY = 'founder-security:answers';
export type Saved = { answers: Answers; context: Context | null; finished: CheckId[] };
const NOTHING: Saved = { answers: {}, context: null, finished: [] };

function cleanContext(input: unknown): Context | null {
  if (!input || typeof input !== 'object') return null;
  const c = input as Record<string, unknown>;
  if (!['me', 'developer', 'cofounder', 'not_built'].includes(c.builtBy as string)) return null;
  const people = Array.isArray(c.people) ? (['cofounder', 'developer', 'employees'] as const).filter((p) => (c.people as unknown[]).includes(p)) : [];
  return { builtBy: c.builtBy as Context['builtBy'], people, live: c.live === true, payments: c.payments === true, mobile: c.mobile === true };
}

export function readSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw) return NOTHING;
    const finished = Array.isArray(raw.finished) ? CHECKS.map((c) => c.id).filter((id) => (raw.finished as unknown[]).includes(id)) : [];
    return { answers: cleanAnswers(raw.answers), context: cleanContext(raw.context), finished };
  } catch {
    return NOTHING;
  }
}

/** Private browsing can refuse to store anything. The check still works; it just isn't there next time. */
export function save(saved: Saved): void {
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* nothing to do */ }
}
export function forget(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to do */ }
}
