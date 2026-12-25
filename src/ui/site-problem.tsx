import type { ReactNode } from 'react';
import { EFFORTS } from '../shared/assessment/types.ts';
import { SEVERITIES } from '../shared/model.ts';
import { wordsFor } from '../shared/watch/rules.ts';
import type { Problem } from '../shared/watch/types.ts';
import { CopyBox } from './copy.tsx';
import { Icon, StatusLabel } from './icons.tsx';
import { SEVERITY_TONE } from './tones.ts';

/** One thing the website check found, folded up until somebody wants it. The same on the free page and in the app. */
export function SiteProblemFold({ problem, host, id, open, aside, children }: { problem: Problem; host: string; id?: string; open?: boolean; /** Follows the title. */ aside?: ReactNode; children?: ReactNode }) {
  const w = wordsFor(problem, host);
  return (
    <details className="found" id={id} open={open}>
      <summary><StatusLabel tone={SEVERITY_TONE[problem.severity]}>{SEVERITIES[problem.severity]}</StatusLabel><span className="found-title">{w.title}{aside}</span><Icon name="down" /></summary>
      <div className="found-body">
        <p>{w.why}</p>
        <h3>How to put it right</h3>
        <ol>{w.fix.map((s) => <li key={s}>{s}</li>)}</ol>
        <p className="quiet">{EFFORTS[w.effort]}</p>
        {w.ask && <><h3>Or ask the tool that built it</h3><CopyBox text={w.ask} what="this request" /></>}
        {children}
      </div>
    </details>
  );
}
