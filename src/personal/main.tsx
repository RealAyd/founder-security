import '../styles/site.css';
import { type FormEvent, useState } from 'react';
import type { Step } from '../shared/personal/parts.ts';
import { type About, NOBODY } from '../shared/personal/searches.ts';
import { CompanySearch } from '../ui/hacked.tsx';
import { RemovalLetter } from '../ui/letter.tsx';
import { readTicks, saveTicks } from '../ui/saved-personal.ts';
import { SelfSearch } from '../ui/self-search.tsx';
import { showStep } from '../ui/steps.tsx';
import { takeOver } from '../ui/take-over.tsx';
import { PersonalCheck } from './start.tsx';

function App({ typed }: { typed: string }) {
  const [ticks, setTicks] = useState(readTicks);
  // Only ever here, on the screen. Closing the page forgets it.
  const [about, setAbout] = useState<About>(NOBODY);
  const tick = (step: string, done: boolean) => {
    const { [step]: _was, ...rest } = ticks;
    const next = done ? { ...rest, [step]: new Date().toISOString() } : rest;
    setTicks(next);
    saveTicks(next);
  };
  const lookUp = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = e.currentTarget.querySelector('input')!.value.trim();
    if (name) setAbout({ ...about, name });
    requestAnimationFrame(() => showStep('search'));
  };
  const tool = (step: Step) => (step.tool === 'companies' ? <CompanySearch /> : step.tool === 'searches' ? <SelfSearch about={about} set={setAbout} /> : step.tool === 'letter' ? <RemovalLetter name={about.name} /> : null);
  const some = Object.keys(ticks).length > 0;
  return <PersonalCheck ticks={ticks} tick={tick} tool={tool} typed={typed} onName={lookUp} clear={some ? () => { setTicks({}); saveTicks({}); } : undefined} />;
}

takeOver('personal', (typed) => <App typed={typed} />);
