import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { question, type QuestionId } from '../../shared/assessment/questions.ts';
import type { Answer } from '../../shared/assessment/types.ts';
import { formatDay } from '../../shared/dates.ts';
import { FACT_LINK, type Known } from '../../shared/tasks.ts';
import { useInside } from '../session.tsx';
import { Button, Problem, useAct } from './act.tsx';

const ANSWERS: [Answer, string][] = [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']];

/** One question about the business. If the register already knows the answer, it says so, and where to change it. */
export function AnswerRow({ id, known, status }: { id: QuestionId; known: Known | null; status?: ReactNode }) {
  const { can, change } = useInside();
  const { act, busy, problem } = useAct();
  const { ask, hint } = question(id);
  const label = `ask-${id}`;
  const register = known?.from === 'register';
  return (
    <li>
      <h3 id={label}>{ask}</h3>
      {hint && <p className="quiet">{hint}</p>}
      {status}
      {register || !can.manage ? <p>{known ? ANSWERS.find(([a]) => a === known.answer)![1] : 'Not answered'}{register && <span className="quiet">, worked out from <Link to={FACT_LINK[id] ?? '/app/accounts'}>your records</Link></span>}</p> : (
        <div className="row" role="group" aria-labelledby={label}>
          {ANSWERS.map(([a, text]) => <Button key={a} small look={known?.answer === a ? 'main' : 'plain'} pressed={known?.answer === a} busy={busy} onClick={() => { if (known?.answer !== a) void act(() => change('PUT', `/facts/${id}`, { answer: a }), 'Answer saved'); }}>{text}</Button>)}
          {known?.at && <span className="quiet">Answered {formatDay(known.at, 'short')}</span>}
        </div>
      )}
      <Problem error={problem} />
    </li>
  );
}
