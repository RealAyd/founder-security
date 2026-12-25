import '../styles/site.css';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { type Check, checkById, mainCheck } from '../shared/assessment/checks.ts';
import { questionsFor } from '../shared/assessment/engine.ts';
import type { QuestionId } from '../shared/assessment/questions.ts';
import { type Answer, AREAS, type Context, EMPTY_CONTEXT, type Question } from '../shared/assessment/types.ts';
import { plural } from '../shared/dates.ts';
import { Icon } from '../ui/icons.tsx';
import { forget, readSaved, save, type Saved } from '../ui/saved-check.ts';
import { ContextFields } from './context.tsx';
import { Results } from './results.tsx';
import { StartScreen } from './start.tsx';

type Step = { at: 'start' } | { at: 'about' } | { at: 'question'; id: string } | { at: 'results' };

function App({ check }: { check: Check }) {
  const [saved, setSaved] = useState<Saved>(readSaved);
  // Arriving from the key rack on the home page, they have already started.
  const [step, setStep] = useState<Step>(() => (location.hash === '#start' ? (saved.context ? next(saved) : { at: 'about' }) : { at: 'start' }));
  const page = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  function next(s: Saved): Step {
    const open = questionsFor(check.questions, s.context ?? EMPTY_CONTEXT).find((q) => !s.answers[q.id as QuestionId]);
    return open ? { at: 'question', id: open.id } : { at: 'results' };
  }
  const keep = (s: Saved) => { setSaved(s); save(s); };
  const go = (to: Step) => { moved.current = true; setStep(to); };

  // Moving on puts the reader, and anyone using a screen reader, at the new heading.
  useEffect(() => {
    document.body.classList.toggle('is-asking', step.at === 'about' || step.at === 'question');
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    page.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [step]);

  const context = saved.context ?? EMPTY_CONTEXT;
  const questions = questionsFor(check.questions, context);
  const left = questions.filter((q) => !saved.answers[q.id as QuestionId]).length;

  const answer = (id: string, value: Answer) => {
    const s = { ...saved, answers: { ...saved.answers, [id]: value } };
    const to = next(s);
    keep(to.at === 'results' && !s.finished.includes(check.id) ? { ...s, finished: [...s.finished, check.id] } : s);
    go(to);
  };

  let screen;
  if (step.at === 'start') {
    const begun = saved.context !== null && left < questions.length;
    screen = (
      <StartScreen check={check}>
        <div className="row">
          <button type="button" className="button is-large" onClick={() => go(saved.context ? next(saved) : { at: 'about' })}>{!begun ? 'Start the check' : left ? 'Carry on' : 'See my results'}</button>
          {begun && <button type="button" className="link" onClick={() => go({ at: 'about' })}>Go through it again</button>}
        </div>
        {begun && left > 0 && <p>{questions.length - left} of {plural(questions.length, 'question')} already answered in this browser.</p>}
      </StartScreen>
    );
  } else if (step.at === 'about') {
    screen = <About context={context} back={() => go({ at: 'start' })} done={(c) => { const s = { ...saved, context: c }; keep(s); const first = questionsFor(check.questions, c)[0]!; go(left === 0 && saved.context ? { at: 'question', id: first.id } : next(s)); }} />;
  } else if (step.at === 'question') {
    const index = Math.max(0, questions.findIndex((q) => q.id === step.id));
    const q = questions[index]!;
    screen = (
      <Ask key={q.id} question={q} number={index + 1} of={questions.length} current={saved.answers[q.id as QuestionId]} answer={(v) => answer(q.id, v)}
        back={() => go(index ? { at: 'question', id: questions[index - 1]!.id } : { at: 'about' })}
        skip={left === 0 ? () => go(index + 1 < questions.length ? { at: 'question', id: questions[index + 1]!.id } : { at: 'results' }) : undefined} />
    );
  } else {
    screen = <Results check={check} answers={saved.answers} context={context} change={(id) => go({ at: 'question', id })} clear={() => { forget(); setSaved(readSaved()); go({ at: 'start' }); }} />;
  }
  return <div ref={page}>{screen}</div>;
}

function About({ context, back, done }: { context: Context; back: () => void; done: (c: Context) => void }) {
  const [c, setC] = useState(context);
  return (
    <section className="ask"><div className="wrap">
      <form onSubmit={(e) => { e.preventDefault(); done(c); }}>
        <h1 tabIndex={-1}>First, a little about what you’ve built</h1>
        <p className="lead">This decides which questions we ask, so you only see the ones that matter to you.</p>
        <ContextFields value={c} onChange={setC} />
        <div className="row"><button type="submit" className="button is-large">Continue</button><button type="button" className="link" onClick={back}>Back</button></div>
      </form>
    </div></section>
  );
}

const CHOICES: { value: Answer; label: string }[] = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unsure', label: 'Not sure' }];

function Ask({ question: q, number, of, current, answer, back, skip }: { question: Question; number: number; of: number; current?: Answer; answer: (a: Answer) => void; back: () => void; skip?: () => void }) {
  return (
    <section className="ask"><div className="wrap">
      <div className="ask-top">
        <p id="where">{AREAS[q.area].label}, question {number} of {of}</p>
        <progress value={number - 1} max={of} aria-labelledby="where" />
      </div>
      <h1 tabIndex={-1}>{q.ask}</h1>
      <p className="lead ask-hint">{q.hint}</p>
      <div className="answers-row" role="group" aria-label="Your answer">
        {CHOICES.map((a) => <button key={a.value} type="button" className="answer" aria-pressed={current === a.value} onClick={() => answer(a.value)}>{a.label}</button>)}
      </div>
      <div className="row">
        <button type="button" className="link" onClick={back}><Icon name="back" />Back</button>
        {skip && current && <button type="button" className="link" onClick={skip}>Keep this answer<Icon name="next" /></button>}
      </div>
      <p className="quiet">“Not sure” is a useful answer. It becomes something to find out.</p>
    </div></section>
  );
}

const root = document.getElementById('check')!;
createRoot(root).render(<StrictMode><App check={checkById(root.dataset.check ?? '') ?? mainCheck} /></StrictMode>);
