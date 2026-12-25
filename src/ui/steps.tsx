import type { ReactNode } from 'react';
import type { Part, Step, Ticks } from '../shared/personal/parts.ts';
import { Away } from './away.tsx';
import { CopyBox } from './copy.tsx';
import { Icon } from './icons.tsx';

type Props = {
  part: Part;
  ticks: Ticks;
  /** Not there until the page is ready to remember it. */
  tick?: (step: string, done: boolean) => void;
  /** What goes inside a step that does something, and doesn't only explain it. */
  tool?: (step: Step) => ReactNode;
  /** The step that starts open. */
  open?: string;
  /** Steps that are somewhere else on the page. */
  without?: string[];
};

/** What to do in one part. The tick is apart from the title, so that something they've already done takes one press. */
export const Steps = ({ part, ticks, tick, tool, open, without = [] }: Props) => (
  <ul className="todo">
    {part.steps.filter((s) => !without.includes(s.id)).map((s) => (
      <li key={s.id} className={ticks[s.id] ? 'is-done' : undefined}>
        <label className="todo-tick"><input type="checkbox" checked={Boolean(ticks[s.id])} disabled={!tick} onChange={(e) => tick?.(s.id, e.target.checked)} /><span className="sr">Done: {s.title}</span></label>
        <details id={`step-${s.id}`} open={open === s.id}>
          <summary><span>{s.title}</span><Icon name="down" /></summary>
          <div className="todo-body">
            <p>{s.why}</p>
            {s.how.length > 1 ? <ul className="plain-list">{s.how.map((h) => <li key={h}>{h}</li>)}</ul> : s.how.map((h) => <p key={h}>{h}</p>)}
            {s.paste && <CopyBox text={s.paste.text} what={s.paste.what} code />}
            {s.links && <ul className="aways">{s.links.map((l) => <li key={l.url}><Away href={l.url}>{l.label}</Away></li>)}</ul>}
            {s.tool && tool?.(s)}
          </div>
        </details>
      </li>
    ))}
  </ul>
);

/** Opens a step from somewhere else on the page, and takes people to it. */
export function showStep(id: string) {
  const step = document.getElementById(`step-${id}`) as HTMLDetailsElement | null;
  if (!step) return;
  step.open = true;
  step.scrollIntoView({ block: 'start' });
  step.querySelector('summary')!.focus({ preventScroll: true });
}
