import { CHECKS, RACK_QUESTIONS } from '../shared/assessment/checks.ts';
import { brand } from '../shared/brand.ts';
import { OFFERS, type Offer } from '../shared/plans.ts';
import { buildReport } from '../shared/reports.ts';
import { SAMPLE_DAY, sampleWorkspace } from '../shared/sample.ts';
import { Icon } from '../ui/icons.tsx';
import { Rack } from '../ui/rack.tsx';
import { ReportBlock } from '../ui/report.tsx';
import { Closing, type Page, PRIMARY } from './layout.tsx';
import { PersonalBox } from './personal.tsx';
import { WebsiteBox } from './website.tsx';

const KEYS: { id: keyof typeof RACK_QUESTIONS; label: string }[] = [
  { id: 'domain', label: 'Domain' }, { id: 'hosting', label: 'Hosting' }, { id: 'code', label: 'Source code' },
  { id: 'database', label: 'Database' }, { id: 'payments', label: 'Payments' }, { id: 'email', label: 'Email' },
];

const Hero = () => (
  <section className="hero">
    <div className="wrap">
      <div className="hero-words">
        <h1><span>You built your business with AI. </span><span>Who’s protecting it?</span></h1>
        <p className="lead">Find out whether you control your applications, accounts, customer information and business credentials.</p>
        <p>Get a personalised security improvement plan in under three minutes.</p>
        <div className="row"><a className="button is-large" href="/check">{PRIMARY}</a><a href="/sample-report">See a sample report</a></div>
        <p className="quiet">No sign-up, no passwords and nothing to install.</p>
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

const Story = () => (
  <section className="story">
    <div className="wrap">
      <h2>Where exactly is every credential that controls my business?</h2>
      <div className="story-words">
        <p>I’ve built multiple applications using AI. I’ve used different hosting providers, databases, payment systems and developers.</p>
        <p>Then I started asking myself that question. And another one: what would happen if somebody else had a copy?</p>
        <p>So I’m building a solution to help founders take back control of their digital assets.</p>
        <p className="signed">{brand.founderName ? `${brand.founderName}, founder of ${brand.name}` : `The founder of ${brand.name}`}</p>
      </div>
    </div>
  </section>
);

function Excerpt() {
  const report = buildReport('action-plan', sampleWorkspace(), SAMPLE_DAY);
  const [standing, first] = report.sections;
  return (
    <section className="excerpt">
      <div className="wrap">
        <div className="excerpt-words">
          <h2>Three minutes from now, you’ll have this</h2>
          <p>A clear view of where you stand, area by area, and the three things to fix first. Each one says what is wrong, why it matters, how to put it right yourself and how long it usually takes.</p>
          <p>It’s based on your answers. We say so plainly, because a questionnaire can’t tell you whether an application is safe. That takes a person looking at it.</p>
          <p><a href="/sample-report">Read the full sample report</a></p>
        </div>
        <div className="paper">
          <p className="quiet">From the sample report for Larkrise Bookings, a fictional business</p>
          {standing!.blocks.map((b) => <ReportBlock key={b.type} block={b.type === 'table' ? { ...b, columns: b.columns.slice(0, 2), rows: b.rows.map((r) => r.slice(0, 2)) } : b} />)}
          <h3>Do these first</h3>
          <ol className="firsts">{first!.blocks.map((b) => b.type === 'action' && <li key={b.title}><strong>{b.title}</strong><span>{b.meta.split('. Due')[0]}</span></li>)}</ol>
        </div>
      </div>
    </section>
  );
}

const STAGES = [
  { title: 'Discover', text: 'Find out what you own, who controls it and where your passwords and keys have ended up.', points: ['A register of every account, app and person', 'What a stranger can see of your website, and of you', 'A plan in order of what could hurt most', 'No passwords needed, at any point'] },
  { title: 'Protect', text: 'Close the gaps, starting with the ones that could cost you the business.', points: ['Two-step sign-in on the accounts that matter', 'Passwords in a manager that you own', 'Exposed keys replaced, not just moved', 'A person to review your application, if you want one'] },
  { title: 'Maintain', text: 'Keep it that way as people and tools come and go.', points: ['Your website looked at every day, so you know when something changes', 'Regular reviews of who can reach what', 'A checklist for every person who leaves', 'A co-founder’s yes on record before a big change', 'A tested way back from a lost phone, laptop or co-founder'] },
];

const Stages = () => (
  <section className="stages">
    <div className="wrap">
      <h2>One place to get in order and stay there</h2>
      <ol>{STAGES.map((s) => <li key={s.title}><h3>{s.title}</h3><p>{s.text}</p><ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul></li>)}</ol>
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

const Checks = () => (
  <section className="five">
    <div className="wrap">
      <div><h2>Start with the question on your mind</h2><p>Five short sets of questions, all free. Each one gives you a plan you can download, with no sign-up.</p></div>
      <CheckList />
    </div>
  </section>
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
  description: 'Find out whether you control your applications, accounts, customer information and business credentials. Get a personal security plan in under three minutes, free.',
  body: (
    <>
      <Hero /><WebsiteBox /><PersonalBox /><Story /><Excerpt /><Stages /><Never /><Checks /><Prices />
      <Closing title="If your laptop disappeared today, could you recover everything?" text="Three minutes will tell you where to start." />
    </>
  ),
};
