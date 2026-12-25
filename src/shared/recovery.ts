import type { QuestionId } from './assessment/questions.ts';
import { question } from './assessment/questions.ts';
import type { Workspace } from './model.ts';
import { known, type Known } from './tasks.ts';

export type Scenario = { id: 'phone' | 'laptop' | 'cofounder'; title: string; test: string; questions: QuestionId[] };

/** Could the business keep going if you lost your phone, your laptop or your technical co-founder tomorrow? */
export const SCENARIOS: Scenario[] = [
  { id: 'phone', title: 'You lose your phone', test: 'Could you still sign in to everything tomorrow morning?', questions: ['phone-loss', 'recovery-setup', 'email-recovery', 'second-person'] },
  { id: 'laptop', title: 'Your laptop is lost or stolen', test: 'Could you carry on from another computer, knowing nobody can read the old one?', questions: ['laptop-protected', 'code-offsite', 'password-manager', 'backups', 'tested-restore'] },
  { id: 'cofounder', title: 'Your technical co-founder or developer is gone', test: 'Could you keep the application running and find someone else to work on it?', questions: ['code-control', 'hosting-control', 'database-access', 'domain-recovery-contact', 'release-alone', 'cofounder-leaves', 'payments-emergency', 'handover-doc', 'recovery-plan'] },
];

/** The ten areas a recovery readiness report covers. */
export const RECOVERY_AREAS: { label: string; question: QuestionId }[] = [
  { label: 'Email recovery', question: 'email-recovery' },
  { label: 'Losing a device', question: 'phone-loss' },
  { label: 'Domain recovery', question: 'domain-recovery-contact' },
  { label: 'Hosting recovery', question: 'hosting-control' },
  { label: 'Source code availability', question: 'code-offsite' },
  { label: 'Database restoration', question: 'tested-restore' },
  { label: 'Payment account recovery', question: 'payments-emergency' },
  { label: 'Emergency administrative access', question: 'second-person' },
  { label: 'Co-founder succession', question: 'cofounder-leaves' },
  { label: 'Business documentation', question: 'handover-doc' },
];

export type Readiness = 'ready' | 'not_ready' | 'unsure' | 'unanswered';
export const READINESS: Record<Readiness, string> = { ready: 'Ready', not_ready: 'Not ready', unsure: 'To confirm', unanswered: 'Not answered' };

export function readiness(id: QuestionId, k: Known | null): Readiness {
  if (!k) return 'unanswered';
  return k.answer === question(id).good ? 'ready' : k.answer === 'unsure' ? 'unsure' : 'not_ready';
}

export type ScenarioState = Scenario & { items: { id: QuestionId; state: Readiness; from: Known['from'] | null; at: string | null }[]; ready: number; state: Readiness; verdict: string };
const VERDICT: Record<Readiness, string> = { not_ready: 'Not ready yet', unanswered: 'Not reviewed yet', unsure: 'Some things to confirm', ready: 'Ready, from what you have told us' };

/** Questions that do not apply to this business (no co-founder, no payments) are left out. */
export function scenarioStates(ws: Workspace, today: string): ScenarioState[] {
  return SCENARIOS.map((s) => {
    const items = s.questions
      .filter((id) => { const q = question(id); return !q.when || q.when(ws.business.context); })
      .map((id) => { const k = known(ws, id, today); return { id, state: readiness(id, k), from: k?.from ?? null, at: k?.at ?? null }; });
    const count = (r: Readiness) => items.filter((i) => i.state === r).length;
    const state: Readiness = count('not_ready') ? 'not_ready' : count('unanswered') === items.length ? 'unanswered' : count('unsure') + count('unanswered') ? 'unsure' : 'ready';
    return { ...s, items, ready: count('ready'), state, verdict: VERDICT[state] };
  });
}
