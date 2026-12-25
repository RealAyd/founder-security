import { CHECKS, RACK_QUESTIONS } from '../shared/assessment/checks.ts';
import { brand } from '../shared/brand.ts';
import { OFFERS, type Offer } from '../shared/plans.ts';
import { Icon } from '../ui/icons.tsx';
import { Rack } from '../ui/rack.tsx';
import { Terrace } from '../ui/terrace.tsx';
import { AddressForm } from '../website/start.tsx';
import { Closing, type Page, PRIMARY } from './layout.tsx';
import { PersonalBox } from './personal.tsx';

const KEYS: { id: keyof typeof RACK_QUESTIONS; label: string }[] = [
  { id: 'domain', label: 'Domain' }, { id: 'hosting', label: 'Hosting' }, { id: 'code', label: 'Source code' },
  { id: 'database', label: 'Database' }, { id: 'payments', label: 'Payments' }, { id: 'email', label: 'Email' },
];

/** The first thing on the page is the thing most people came for: a box for their website's address. A small script takes it across. */
const Hero = () => (
  <section className="opening site-top home-top">
    <div className="wrap">
      <h1><span>You built your business with AI. </span><span>Who’s protecting it?</span></h1>
      <p className="lead">Put in your website’s address. We’ll look at it from the outside, the way a stranger would, and show you what they’d find. It’s free, and you don’t need an account.</p>
      <AddressForm id="home-address" />
      <noscript><p className="note">This needs JavaScript. Our <a href="/guides">guides</a> work without it.</p></noscript>
      <Terrace />
    </div>
  </section>
);

/** Who holds what: the founder's own question, the key rack to try it on, and the questions that turn it into a plan. */
const Keys = () => (
  <section className="keys">
    <div className="wrap">
      <div className="keys-words">
        <h2>Where exactly is every credential that controls my business?</h2>
        <p>I’ve built multiple applications using AI. I’ve used different hosting providers, databases, payment systems and developers.</p>
        <p>Then I started asking myself that question. And another one: what would happen if somebody else had a copy?</p>
        <p>So I’m building a solution to help founders take back control of their digital assets.</p>
        <p className="signed">{brand.founderName ? `${brand.founderName}, founder of ${brand.name}` : `The founder of ${brand.name}`}</p>
        <div className="row"><a className="button is-large" href="/check">{PRIMARY}</a><a href="/sample-report">See a sample report</a></div>
        <p className="quiet">A few questions, then a plan of your own in under three minutes. No sign-up, no passwords and nothing to install.</p>
      </div>
      <form className="board" id="rack" aria-labelledby="rack-title">
        <h2 id="rack-title">Who holds each key?</h2>
        <Rack slots={KEYS.map((k) => ({
          id: k.id, label: k.label, state: 'empty',
          children: (
            <label className="held">
              <span className="sr">{k.label}: </span><span>Held by</span>
              <select name={RACK_QUESTIONS[k.id]} defaultValue="" autoComplete="off">
                <option value="">Choose</option><option value="yes">Me</option><option value="no">Someone else</option><option value="unsure">Not sure</option>
              </select>
            </label>
          ),
        }))} />
        <div className="board-foot">
          <p id="rack-result" aria-live="polite">Start with the ones you know. Your answers stay in this browser.</p>
          <a className="button is-light" href="/check#start" id="rack-go" hidden>Carry on with the check</a>
        </div>
      </form>
    </div>
  </section>
);

export const NEVER = ['Your passwords', 'Your API keys or signing keys', 'Your recovery codes', 'The master password to your password manager', 'Remote control of your computer'];

const Never = () => (
  <section className="never">
    <div className="wrap">
      <div>
        <h2>We never ask for the keys themselves</h2>
        <p>We help you record that an account exists, who holds it and how it’s protected. The secret stays with you.</p>
        <p>That’s the principle everything here is built on: we do the work of securing your business without requiring you to surrender control of it, even to us.</p>
        <p><a href="/how-we-protect-you">How we protect your information</a></p>
      </div>
      <ul>{NEVER.map((n) => <li key={n}><Icon name="cross" size={22} />{n}</li>)}</ul>
    </div>
  </section>
);

export const CheckList = ({ without }: { without?: string }) => (
  <ul className="checks">
    {CHECKS.filter((c) => c.id !== without).map((c) => (
      <li key={c.id}><a href={c.path}><span className="checks-ask">{c.question}</span><span className="checks-name">{c.name}. {c.minutes}.</span></a></li>
    ))}
  </ul>
);

const Prices = () => {
  const now = (Object.values(OFFERS) as Offer[]).filter((o) => o.status !== 'coming');
  return (
    <section className="prices">
      <div className="wrap">
        <h2>Pay once, or not at all</h2>
        <table>
          <caption className="sr">Prices</caption>
          <tbody>{now.map((o) => <tr key={o.id}><th scope="row">{o.name}</th><td className="price">{o.price}</td><td>{o.summary}</td></tr>)}</tbody>
        </table>
        <p><a href="/pricing">See what each one includes</a></p>
      </div>
    </section>
  );
};

export const home: Page = {
  path: '/',
  title: `${brand.name}: security for founders who build with AI`,
  description: 'Type your website’s address and see what a stranger can see. Then find out what’s online about you, and who holds the keys to your business. Free, with no sign-up.',
  body: (
    <>
      <Hero /><PersonalBox /><Keys /><Never /><Prices />
      <Closing title="Could somebody break into your website?" text="Find out in a few seconds. It’s free, and you don’t need an account." action={['/website-check', 'Check my website']} />
    </>
  ),
};
