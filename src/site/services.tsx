import { CREDENTIAL_ACTIONS, FINDING_FLOW, SCOPES } from '../shared/model.ts';
import { OFFERS, type Offer, PLANS } from '../shared/plans.ts';
import { Closing, Opening, type Page, Part } from './layout.tsx';

/* ---------- For founders ---------- */

const COVERS: Record<keyof typeof SCOPES, string> = {
  signin: 'How people prove who they are, and what happens when they forget',
  permissions: 'Whether each person can reach only what they should',
  database: 'How it’s set up, and who and what may read or change it',
  data: 'What you hold about people, where it goes and how it’s protected',
  admin: 'Who has the most powerful access, and whether they still need it',
  secrets: 'Where keys are kept, and whether any are exposed',
  dependencies: 'Known problems in the code you didn’t write',
  payments: 'Whether orders and refunds can be tampered with',
  hosting: 'Settings that leave something open that should be shut',
  backups: 'Whether you could really get your data back',
  mobile: 'What the app stores on the phone and how it talks to your server',
  encryption: 'Whether information is protected with current, supported methods',
};

const FLOW: Record<(typeof FINDING_FLOW)[number], [string, string]> = {
  confirmed: ['Finding confirmed', 'We show you the evidence and what it means for your customers.'],
  proposed: ['Correction proposed', 'We explain what should change and roughly how much work it is.'],
  approved: ['You approve it', 'Nothing changes until you say so.'],
  testing: ['Tried in a test environment', 'The change is made somewhere that isn’t your live application.'],
  verified_test: ['Checked', 'We test that the problem has gone and that everything else still works.'],
  released: ['Released', 'You put the change live when you’re ready.'],
  verified: ['Checked again', 'We repeat the test on the live application.'],
};

const founders: Page = {
  path: '/services/founders',
  title: 'Security help for founders',
  description: 'Do it yourself for free, have us work through it with you, or ask a person to review your application. You keep every password and approve every change.',
  body: (
    <>
      <Opening title="Get your business secured without handing it over" lead="Do it yourself for free, work through it with us, or have a person examine your application. You keep every password and approve every change.">
        <div className="row"><a className="button" href="/check">Start with the free check</a><a href="/contact">Book a consultation</a></div>
      </Opening>
      <Part title="Do it yourself">
        <p>The free check gives you a plan with steps you can follow alone. Make an account when you want to keep track of it.</p>
        <p><strong>{OFFERS.essentials.name}, {OFFERS.essentials.price} once.</strong> For founders who want the whole picture: every account, every person who can reach it, a checklist for anyone who leaves, and documents your co-founder could use if you were unreachable.</p>
        <p><a href="/pricing">Compare what’s included</a></p>
      </Part>
      <Part title="Work through it with us" tint>
        <p><strong>{OFFERS.secure.name}, {OFFERS.secure.price} once.</strong> Everything in {OFFERS.essentials.name}, plus a guided session to protect the accounts your business depends on.</p>
        <ol className="steps">
          <li><strong>You choose what matters most.</strong> Usually email first, then domain, hosting, code, database and payments.</li>
          <li><strong>You stay at the keyboard.</strong> We tell you where to click and why. You type every password yourself, and we never need to see one.</li>
          <li><strong>You choose a password manager.</strong> The account is in your name, you hold the master password, and you can stop working with us at any time without losing anything.</li>
          <li><strong>We write down what changed.</strong> Your register and action plan show what’s done and what’s left.</li>
        </ol>
      </Part>
      <Part title="Have your application reviewed">
        <p><strong>{OFFERS.review.name}, {OFFERS.review.price.toLowerCase()}.</strong> A named person examines your application, tells you what they found and shows you how they know. We agree in writing what will and won’t be looked at before anything starts.</p>
        <p>We review websites, online shops, SaaS products, customer portals, internal tools and mobile apps, including ones built with AI.</p>
        <h3>What a review can cover</h3>
        <dl className="pairs">{(Object.keys(SCOPES) as (keyof typeof SCOPES)[]).map((k) => <div key={k}><dt>{SCOPES[k]}</dt><dd>{COVERS[k]}</dd></div>)}</dl>
        <h3>From finding to fixed</h3>
        <p>Code that runs isn’t proof that a problem is gone, so every correction goes through the same steps.</p>
        <ol className="flow">{FINDING_FLOW.map((k) => <li key={k}><strong>{FLOW[k][0]}</strong><span>{FLOW[k][1]}</span></li>)}</ol>
        <p>Every finding also says who’s responsible for fixing it, and what it doesn’t cover.</p>
        <p><a href="/team">Who does the reviews</a></p>
      </Part>
      <Part title="What we won’t do" tint>
        <ul className="plain-list">
          <li>Change your live application without your approval.</li>
          <li>Look at anything outside the scope you agreed, or any system you don’t have the right to let us test.</li>
          <li>Delete your emails, notes or documents.</li>
          <li>Tell you that you’re completely protected. Nobody can promise that.</li>
        </ul>
      </Part>
      <Closing title="Not sure which one you need?" text="The free check will tell you, and it takes less time than an email to us." second={['/contact', 'Talk to us instead']} />
    </>
  ),
};

/* ---------- For agencies ---------- */

const agencies: Page = {
  path: '/services/agencies',
  title: 'For agencies that build for clients',
  description: 'Give every client a clean, documented handover: who owns each account, who has access, and what they need to carry on without you.',
  body: (
    <>
      <Opening title="Hand over every project cleanly" lead="Your client needs to own what you built and be able to run it without you. A documented handover protects them, and it protects you when something goes wrong a year later.">
        <div className="row"><a className="button" href="/contact?about=waitlist">Join the agency waiting list</a></div>
      </Opening>
      <Part title="What you can do today">
        <p>Set up a separate workspace for each client, invite them, and make them its owner when you hand over. Each one stays completely separate from the others.</p>
        <ul className="plain-list">
          <li>Record every account the project depends on and whose name it’s in.</li>
          <li>Record who on your team can reach it, with an end date.</li>
          <li>Work through the offboarding checklist when your contract ends.</li>
          <li>Give the client a technical handover checklist and an ownership register as PDFs.</li>
        </ul>
        <p>Each client workspace uses the ordinary <a href="/pricing">prices for founders</a>.</p>
      </Part>
      <Part title="What’s coming" tint>
        <p>The agency plan isn’t available yet. We expect it to start {OFFERS.agency.price.replace('From', 'from')} a month and to include:</p>
        <ul className="plain-list">{OFFERS.agency.includes.map((x) => <li key={x}>{x}</li>)}</ul>
        <p>Join the waiting list and tell us how many clients you look after. It helps us decide what to build first.</p>
      </Part>
      <Part title="What every client should receive">
        <p>If you do nothing else, make sure they have these before your last invoice:</p>
        <ul className="plain-list">
          <li>The source code, with its history, in an account they own.</li>
          <li>Ownership of the domain, hosting and database accounts, not an invitation to yours.</li>
          <li>A list of every key the application uses, by name and never by value.</li>
          <li>Instructions for releasing a change and restoring a backup, tried once by someone else.</li>
          <li>Written confirmation that your own access has been removed.</li>
        </ul>
        <p><a href="/guides/prepare-a-technical-handover">How to prepare a technical handover</a></p>
      </Part>
      <Closing title="Be one of the first" text="Tell us about your agency and we’ll write when the plan is ready. That’s the only thing we’ll use your address for." action={['/contact?about=waitlist', 'Join the agency waiting list']} />
    </>
  ),
};

/* ---------- Moving credentials ---------- */

const RULES: [string, string][] = [
  ['AI', 'Never sees a password or key'],
  ['Your master password', 'We never ask for it'],
  ['Recovery codes', 'Never sent to our servers'],
  ['Where credentials live', 'In a password manager you own and control'],
  ['Our logs', 'Never contain a password, a key or anything you’ve typed'],
  ['Trackers', 'None, on any page'],
  ['Deleting your originals', 'Never automatic. You do it, when you’re ready'],
  ['Changes to live systems', 'Only when you’ve approved them'],
  ['If something fails', 'The old credential keeps working until the new one is proven'],
  ['Our support team', 'Has no way to see your passwords, because we don’t hold them'],
];

const migration: Page = {
  path: '/credential-migration',
  title: 'Move your passwords and keys somewhere safe',
  description: 'Get help organising passwords and API keys from emails, notes and chats into a password manager you control. We never see them.',
  body: (
    <>
      <Opening title="Stop searching through years of emails, notes and conversations for your business credentials" lead="Get help organising and protecting them in a secure vault you control.">
        <div className="row"><a className="button" href="/contact">Ask for a quote</a><a href="/check/credential-hygiene">Check which ones are exposed, free</a></div>
      </Opening>
      <Part title="Moving a password doesn’t cancel the old copies">
        <p>Remember the password you emailed yourself? The API key you sent your developer? The recovery code you took a screenshot of?</p>
        <p>Putting them in a password manager is worth doing, but every old copy still opens the door. Anything that’s been somewhere it shouldn’t be needs replacing at the provider, not just moving.</p>
      </Part>
      <Part title="How it works today" tint>
        <p>We guide you. You do the typing. That’s slower than handing everything over, and it means nobody but you ever holds your credentials.</p>
        <ol className="steps">
          <li><strong>Choose a password manager.</strong> We help you pick an established one. It’s in your name and you hold the master password.</li>
          <li><strong>List what you have, by name.</strong> “Stripe secret key”, never the key itself.</li>
          <li><strong>Decide what happens to each one.</strong> We recommend an action and explain why. You decide.</li>
          <li><strong>Replace and store.</strong> Create the new one, put it straight into your password manager, switch your application over and check it works.</li>
          <li><strong>Cancel the old one.</strong> Only once the new one is proven.</li>
          <li><strong>Clear up the copies.</strong> You delete the old messages and notes yourself, if you want to.</li>
        </ol>
      </Part>
      <Part title="What can happen to each credential">
        <dl className="pairs">{Object.values(CREDENTIAL_ACTIONS).map((a) => <div key={a.label}><dt>{a.label}</dt><dd>{a.meaning}</dd></div>)}</dl>
      </Part>
      <Part title="Rules we don’t bend" tint>
        <dl className="pairs">{RULES.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </Part>
      <Part title="What we don’t offer yet">
        <p>We don’t have a tool that searches your email, chats or computer for passwords. We’d like to build one that runs on your own machine. It’s also the feature that could do the most harm if it were done badly, so it won’t be released until independent security professionals have reviewed it.</p>
        <p>Your password manager may charge its own subscription. You buy that from them directly.</p>
      </Part>
      <Closing title="Tell us roughly what you have" text="How many accounts, how many people, and which tools you built with. No passwords, please. We’ll reply with a quote." action={['/contact', 'Ask for a quote']} />
    </>
  ),
};

/* ---------- Pricing ---------- */

const ACTIONS: Record<string, [string, string]> = {
  check: ['/check', 'Start the free check'], essentials: ['/app/start?plan=essentials', `Get ${OFFERS.essentials.name}`], secure: ['/app/start?plan=secure', `Get ${OFFERS.secure.name}`],
  review: ['/contact', 'Ask for a quote'], continuous: ['/contact?about=waitlist', 'Join the waiting list'], agency: ['/contact?about=waitlist', 'Join the waiting list'],
};
const OfferRow = ({ offer: o, strong }: { offer: Offer; strong?: boolean }) => (
  <article className="offer" id={o.id}>
    <div className="offer-price"><h3>{o.name}</h3><p><strong>{o.price}</strong> {o.cadence}</p></div>
    <div className="offer-what"><p>{o.summary}</p><ul className="ticks">{o.includes.map((x) => <li key={x}>{x}</li>)}</ul></div>
    <a className={`button${strong ? '' : ' is-plain'}`} href={ACTIONS[o.id]![0]}>{ACTIONS[o.id]![1]}</a>
  </article>
);

const pricing: Page = {
  path: '/pricing',
  title: 'Pricing',
  description: 'Start free. Pay £49 once for the full register and recovery plan, or £249 once to work through it with us. Application reviews from £499.',
  body: (
    <>
      <Opening title="Pay once, or not at all" lead="The checks and your first action plan are free. Everything you can buy today is a single payment, with no subscription." />
      <section className="offers"><div className="wrap">
        <h2 className="sr">Available now</h2>
        {(Object.values(OFFERS) as Offer[]).filter((o) => o.status !== 'coming').map((o) => <OfferRow key={o.id} offer={o} strong={o.id === 'check'} />)}
        <h2>Not available yet</h2>
        <p className="quiet">We’ll only build these if people want them. The prices could change.</p>
        {(Object.values(OFFERS) as Offer[]).filter((o) => o.status === 'coming').map((o) => <OfferRow key={o.id} offer={o} />)}
      </div></section>
      <Part title="Questions about paying" tint>
        <dl className="answers">
          <div><dt>Do I need an account to try it?</dt><dd>No. All five checks work without one, and you can download your plan.</dd></div>
          <div><dt>What happens if I never pay?</dt><dd>You keep your free account, your register of up to {PLANS.free.assets} accounts and your action plan.</dd></div>
          <div><dt>Is moving my passwords and keys included?</dt><dd>{OFFERS.secure.name} includes help setting up a password manager. If you have a lot to move, or a lot to fix, we quote for that separately once we know what’s involved.</dd></div>
          <div><dt>Does the password manager cost extra?</dt><dd>Some have a free version and most charge a subscription. You buy it from them, in your own name, so it’s yours whatever happens with us.</dd></div>
          <div><dt>Why is a review “from” £499?</dt><dd>A small website and a payments platform aren’t the same amount of work. You get a fixed price and a written scope before you decide.</dd></div>
        </dl>
      </Part>
      <Closing title="Find out if you need any of this" text="The free check takes under three minutes, and it might tell you that you’re in good shape." second={['/sample-report', 'See a sample report']} />
    </>
  ),
};

export const services: Page[] = [founders, agencies, migration, pricing];
