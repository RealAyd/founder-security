import type { ReactNode } from 'react';
import type { Check } from '../shared/assessment/checks.ts';

export const HOW = 'No sign-up. Your answers stay in your browser.';

/**
 * The first screen. It is also written into the page itself, so it is there
 * before any JavaScript has loaded and the app takes over without a jump.
 */
export function StartScreen({ check, children }: { check: Check; children?: ReactNode }) {
  return (
    <section className="check-start">
      <div className="wrap">
        <div>
          <h1 tabIndex={-1}>{check.question}</h1>
          <p className="lead">{check.intro}</p>
          {children ?? <div className="row"><button type="button" className="button is-large">Start the check</button></div>}
          <p className="quiet">{check.minutes}. {HOW}</p>
        </div>
        <div className="check-learn"><h2>What you’ll find out</h2><ul className="ticks">{check.learn.map((x) => <li key={x}>{x}</li>)}</ul></div>
      </div>
    </section>
  );
}
