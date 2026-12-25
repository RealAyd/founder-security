import type { FormEventHandler, ReactNode } from 'react';
import { CANT_SEE, LEFT_OUT, type Step, type Ticks, views } from '../shared/personal/parts.ts';
import { StatusLabel } from '../ui/icons.tsx';
import { Steps } from '../ui/steps.tsx';
import { Windows } from '../ui/windows.tsx';

const NameForm = ({ typed, onSubmit }: { typed?: string; onSubmit?: FormEventHandler<HTMLFormElement> }) => (
  // This method sends nothing by itself, so pressing the button before our script has loaded doesn't lose what they typed.
  <form className="address" method="dialog" onSubmit={onSubmit} noValidate>
    <label htmlFor="who">Your name</label>
    <div className="address-row">
      {/* It has no name of its own, so what's typed can never end up in a link or in anybody's records. */}
      <input id="who" className="input" type="text" autoComplete="name" maxLength={100} defaultValue={typed} aria-describedby="who-hint" />
      <button type="submit" className="button is-large">Look myself up</button>
    </div>
    <p className="quiet" id="who-hint">It stays on this page. We don’t save it, and it isn’t sent to us.</p>
  </form>
);

type Props = {
  ticks?: Ticks;
  tick?: (step: string, done: boolean) => void;
  tool?: (step: Step) => ReactNode;
  /** Their name, if they'd begun before the script arrived. */
  typed?: string;
  onName?: FormEventHandler<HTMLFormElement>;
  /** Clears what this browser remembers. Only there when it remembers something. */
  clear?: () => void;
};

/** The whole page. It's also written into the file itself, so the advice is there before any script has loaded, or without one. */
export function PersonalCheck({ ticks = {}, tick, tool, typed, onName, clear }: Props) {
  const all = views(ticks);
  const inside = (s: Step) => (s.tool === 'leaks' ? <div className="note"><p>With a free account, we look it up for you, and look again about once a week. We ask you to show that the address is yours first, so that nobody can use us to look into you.</p><p><a href="/app/personal">Have mine looked up</a></p></div> : tool?.(s));
  return (
    <>
      <header className="opening site-top"><div className="wrap">
        <h1>What could a stranger find out about me?</h1>
        <p className="lead">There are seven windows into your life online. Look through each one the way a stranger would, then draw the curtains on whatever you’d rather keep to yourself.</p>
        <NameForm typed={typed} onSubmit={onName} />
        <Windows views={all} />
      </div></header>
      {all.map(({ part, state, words }, i) => (
        <section key={part.id} id={part.id} className={`part${i % 2 ? ' is-tint' : ''}`}><div className="wrap">
          <div><h2>{part.title}</h2><p>{part.intro}</p>{state !== 'bare' && <p><StatusLabel tone={state === 'drawn' ? 'good' : 'unverified'}>{words}</StatusLabel></p>}</div>
          <div className="part-body"><Steps part={part} ticks={ticks} tick={tick} tool={inside} open={part.steps[0]!.id === 'leaks' ? 'leaks' : undefined} /></div>
        </div></section>
      ))}
      <section className="part is-tint no-print"><div className="wrap"><h2>Have us keep looking</h2><div className="part-body">
        <p>Companies are hacked all the time. Make a free account, and we’ll keep looking up your email addresses, remember what you’ve done here, and tell you when something new turns up. Nobody you work with can see any of it.</p>
        <p><a className="button" href="/app/personal">Keep looking for me, free</a></p>
      </div></div></section>
      <section className="part"><div className="wrap"><h2>What this can’t show you</h2><div className="part-body">
        <p>Nobody can see the whole of the internet, and nor can we. This won’t tell you about:</p>
        <ul className="plain-list">{CANT_SEE.map((c) => <li key={c}>{c}</li>)}</ul>
      </div></div></section>
      <section className="part is-tint"><div className="wrap"><h2>What we won’t do, and why</h2><div className="part-body">
        <dl className="pairs">{LEFT_OUT.map((l) => <div key={l.what}><dt>{l.what}</dt><dd>{l.why}</dd></div>)}</dl>
      </div></div></section>
      <section className="part"><div className="wrap"><h2>What’s remembered</h2><div className="part-body">
        <p>Which steps you’ve ticked, in this browser and nowhere else. What you type into the searches and the letter isn’t saved, and never reaches us. If you look up a company, its name does reach us, and we don’t keep it.</p>
        {clear && <div className="row"><button type="button" className="button is-plain" onClick={clear}>Clear my ticks</button></div>}
      </div></div></section>
    </>
  );
}
