import { doorOf, ofStep } from '../shared/watch/results.ts';
import { DEEPER_STEPS, type Problem, PUBLIC_STEPS, type StepId, type StepRecord, STEPS } from '../shared/watch/types.ts';
import { type Door, Doors } from './doors.tsx';
import { StatusLabel } from './icons.tsx';

type Check = {
  steps: Partial<Record<StepId, Pick<StepRecord, 'outcome'>>>;
  problems: readonly Problem[];
  /** Still there, but somebody has decided to live with them. */
  left?: readonly Problem[];
  proved: boolean;
  /** The doors being tried at this moment. */
  trying: readonly StepId[];
};

function door(step: StepId, { steps, problems, left = [], proved, trying }: Check): Pick<Door, 'state' | 'children'> {
  if (trying.includes(step)) return { state: 'trying', children: <span>{STEPS[step].doing}</span> };
  const { state, tone, words } = doorOf(steps[step]?.outcome, ofStep(problems, step), ofStep(left, step).length);
  if (state === 'waiting') return { state, children: <span>{STEPS[step].proof && !proved ? 'Waiting for you' : words}</span> };
  return { state, children: <StatusLabel tone={tone}>{words}</StatusLabel> };
}

/** Everything a website check looks at. The first two are for anybody. The other five wait for the owner. Without a check, the doors are only drawn. */
export function Terrace({ check }: { check?: Check }) {
  const row = (steps: StepId[]) => <Doors doors={steps.map((s) => ({ id: s, label: STEPS[s].label, ...(check ? door(s, check) : { state: 'waiting' as const }) }))} />;
  return (
    <div className="terrace"><div className="terrace-rows">
      <section><h2>What anyone can see</h2>{row(PUBLIC_STEPS)}</section>
      <section><h2>{check?.proved ? 'What only you could ask for' : 'What we only look at for the owner'}</h2>{row(DEEPER_STEPS)}</section>
    </div></div>
  );
}
