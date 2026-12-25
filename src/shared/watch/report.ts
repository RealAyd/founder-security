import { EFFORTS } from '../assessment/types.ts';
import { dayOf } from '../dates.ts';
import { SEVERITIES } from '../model.ts';
import type { Block, Report } from '../reports.ts';
import { doorOf, grouped, headline, LIMITS, NOT_PROOF, ofStep, urgency } from './results.ts';
import { wordsFor } from './rules.ts';
import { type Address, ADDRESS_STATE, type Found, HOW, type Problem, type StepId, STEP_IDS, STEPS, type StepRecord } from './types.ts';

export type Checked = { host: string; steps: Partial<Record<StepId, Pick<StepRecord, 'outcome' | 'notes'>>>; problems: readonly Problem[]; found: Found[]; addresses: Address[] };

/** Everything on the results page, as a report that can be saved as a PDF. */
export function websiteReport({ host, steps, problems, found, addresses }: Checked, date = dayOf()): Report {
  const action = (p: Problem): Block => { const w = wordsFor(p, host); return { type: 'action', title: w.title, meta: `${SEVERITIES[p.severity]}. ${EFFORTS[w.effort]}`, why: w.why, steps: w.fix }; };
  const table = (columns: [string, number][], rows: string[][]): Block => ({ type: 'table', columns: columns.map(([label, width]) => ({ label, width })), rows, empty: '' });
  const notes = STEP_IDS.flatMap((s) => steps[s]?.notes ?? []);
  return {
    id: 'action-plan', title: 'Website check', subject: host, date,
    summary: `${headline(problems)}. ${urgency(problems)}`.trim(),
    sections: [
      { title: 'What we looked at', blocks: [table([['Where we looked', 40], ['What we found', 60]], STEP_IDS.map((s) => [STEPS[s].label, doorOf(steps[s]?.outcome, ofStep(problems, s)).words]))] },
      ...grouped(problems).map((g) => ({ title: g.label, intro: g.meaning, blocks: g.problems.map(action) })),
      ...(found.length ? [{ title: 'Accounts behind this website', intro: 'Worked out from what the website and its domain already show. Make sure each one is in your name, or your company’s.', blocks: [table([['Account', 40], ['How we know', 60]], found.map((f) => [f.name, HOW[f.how]]))] }] : []),
      ...(addresses.length ? [{ title: 'Other addresses under your domain', blocks: [table([['Address', 60], ['What happens there', 40]], addresses.map((a) => [a.name, ADDRESS_STATE[a.state]]))] }] : []),
      { title: 'What we didn’t see', blocks: [...(notes.length ? [{ type: 'list' as const, items: [...new Set(notes)] }, { type: 'text' as const, text: 'No check like this one can see:' }] : [{ type: 'text' as const, text: 'No check like this one can see:' }]), { type: 'list', items: LIMITS }] },
    ],
    footer: NOT_PROOF,
  };
}
