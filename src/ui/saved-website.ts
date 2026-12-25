import { isPublicName } from '../shared/watch/address.ts';
import { newVisitor, VISITOR } from '../shared/watch/inputs.ts';
import { isRule } from '../shared/watch/rules.ts';
import { type StepId, type StepResult, STEP_IDS } from '../shared/watch/types.ts';

/**
 * A website check done without an account is kept in this browser and nowhere else, so that somebody can go and
 * put their code on the website, and come back. The random word is what makes the code theirs.
 */
const KEY = 'founder-security:website';
export type SavedWebsite = {
  host: string;
  visitor: string;
  at: string;
  domain: string;
  borrowed: boolean;
  code: string;
  proof: 'dns' | 'page' | null;
  steps: Partial<Record<StepId, StepResult>>;
};

export const newCheck = (host: string): SavedWebsite => ({ host, visitor: newVisitor(), at: new Date().toISOString(), domain: host, borrowed: false, code: '', proof: null, steps: {} });

/** An older page may have saved it, so anything we no longer have words for is left out. */
export function readWebsite(): SavedWebsite | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SavedWebsite | null;
    if (!s || !isPublicName(String(s.host)) || !VISITOR.test(String(s.visitor)) || !Date.parse(s.at)) return null;
    const steps = Object.fromEntries(STEP_IDS.flatMap((id) => {
      const r = s.steps?.[id];
      return r && Array.isArray(r.problems) && Array.isArray(r.notes) && Array.isArray(r.found) ? [[id, { ...r, problems: r.problems.filter((p) => isRule(p.rule) && Array.isArray(p.more)) }]] : [];
    }));
    return { ...newCheck(s.host), ...s, steps };
  } catch {
    return null;
  }
}
export function saveWebsite(s: SavedWebsite): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* It still works. It just won't be there next time. */ }
}
export function forgetWebsite(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to do */ }
}
