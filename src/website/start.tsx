import type { FormEventHandler, ReactNode } from 'react';
import { type DoorState } from '../shared/watch/results.ts';
import { DEEPER_STEPS, PUBLIC_STEPS, type StepId, STEPS } from '../shared/watch/types.ts';
import { Doors } from '../ui/doors.tsx';

/** The box for an address. The home page has one too, as plain HTML with a small script. */
export const AddressForm = ({ id = 'address', start, problem, onSubmit }: { id?: string; start?: string; problem?: string; onSubmit?: FormEventHandler<HTMLFormElement> }) => (
  <form className="address" id={`${id}-form`} onSubmit={onSubmit} noValidate>
    <label htmlFor={id}>Your website’s address</label>
    <div className="address-row">
      {/* It has no name, so an address can never end up in a link or in anybody's records. */}
      <input id={id} className="input" type="text" inputMode="url" autoComplete="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={500} defaultValue={start} aria-invalid={problem ? true : undefined} aria-describedby={`${id}-error ${id}-hint`} />
      <button type="submit" className="button is-large">Check my website</button>
    </div>
    <p className="error" id={`${id}-error`} role="alert" hidden={!problem}>{problem}</p>
    <p className="quiet" id={`${id}-hint`}>Only check a website that’s yours, or that you’ve been asked to check. We look, and never change anything.</p>
  </form>
);

const WAITING = () => ({ state: 'waiting' as const, children: undefined });

/** The first two are for anybody. The other five wait for the owner. */
export function Terrace({ door = WAITING, proved }: { door?: (step: StepId) => { state: DoorState; children?: ReactNode }; proved?: boolean }) {
  const row = (steps: StepId[]) => <Doors doors={steps.map((s) => ({ id: s, label: STEPS[s].label, ...door(s) }))} />;
  return (
    <div className="terrace">
      <section><h2>What anyone can see</h2>{row(PUBLIC_STEPS)}</section>
      <section><h2>{proved ? 'What only you could ask for' : 'What we only look at for the owner'}</h2>{row(DEEPER_STEPS)}</section>
    </div>
  );
}

const Covers = ({ steps }: { steps: StepId[] }) => <dl className="pairs">{steps.map((s) => <div key={s}><dt>{STEPS[s].label}</dt><dd>{STEPS[s].covers}.</dd></div>)}</dl>;

/** The first screen. It's also written into the page itself, so it's there before any script has loaded. */
export const StartScreen = ({ form }: { form?: ReactNode }) => (
  <>
    <header className="opening site-top"><div className="wrap">
      <h1 tabIndex={-1}>Could somebody break into my website?</h1>
      <p className="lead">Type its address. We’ll look at it from the outside, the way a stranger would, and show you what they’d find.</p>
      {form ?? <AddressForm />}
      <Terrace />
    </div></header>
    <section className="part"><div className="wrap"><h2>What we look at straight away</h2><div className="part-body">
      <p>Any visitor could see these, so there’s nothing to set up. It takes a few seconds and you don’t need an account.</p>
      <Covers steps={PUBLIC_STEPS} />
    </div></div></section>
    <section className="part is-tint"><div className="wrap"><h2>What we look at once you’ve shown it’s yours</h2><div className="part-body">
      <p>These look for things you wouldn’t want a stranger to find, so we won’t do them for a stranger. You put a short code on your website, and we go on from there.</p>
      <Covers steps={DEEPER_STEPS} />
    </div></div></section>
  </>
);
