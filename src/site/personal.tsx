import { PersonalCheck } from '../personal/start.tsx';
import { views } from '../shared/personal/parts.ts';
import { Windows } from '../ui/windows.tsx';
import { Closing, type Page } from './layout.tsx';

/* ---------- The personal check ---------- */

/** On the home page, after the box for a website. */
export const PersonalBox = () => (
  <section className="look-in">
    <div className="wrap">
      <div><h2>And what could a stranger find out about you?</h2><p>Somebody who can’t get into your website might start with you instead. Look through seven windows into your life online, and draw the curtains on whatever you’d rather keep to yourself.</p></div>
      <p><a className="button is-large" href="/personal-check">Start my personal check</a></p>
      <Windows views={views({})} page="/personal-check" />
    </div>
  </section>
);

export const personalCheck: Page = {
  path: '/personal-check',
  title: 'Personal check: what could a stranger find out about me?',
  description: 'Seven windows into your life online: your email, passwords, home, old accounts, cards, pictures and phone. See what shows, and take it down. Free, with no sign-up.',
  entry: 'personal',
  body: (
    <>
      <noscript><div className="wrap"><p className="note">The advice on this page works without JavaScript. The searches, the letter and the ticks need it.</p></div></noscript>
      <div id="personal"><PersonalCheck /></div>
      <Closing title="Could somebody break into your website?" text="You’ve looked at yourself. Now look at the business the same way. It’s free, and you don’t need an account." action={['/website-check', 'Check my website']} />
    </>
  ),
};
