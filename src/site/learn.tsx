import { type Check, checkById, CHECKS } from '../shared/assessment/checks.ts';
import { brand } from '../shared/brand.ts';
import { formatDay } from '../shared/dates.ts';
import { type GuideBlock, GUIDES } from '../shared/guides.ts';
import { buildReport } from '../shared/reports.ts';
import { SAMPLE_DAY, sampleWorkspace } from '../shared/sample.ts';
import { StartScreen } from '../check/start.tsx';
import { ReportView } from '../ui/report.tsx';
import { CheckList } from './home.tsx';
import { Closing, Opening, type Page } from './layout.tsx';

/* ---------- Free checks ---------- */

const checkPage = (check: Check): Page => ({
  path: check.path,
  title: `${check.name}: ${check.question.charAt(0).toLowerCase()}${check.question.slice(1)}`,
  description: check.description,
  entry: 'check',
  body: (
    <>
      <div id="check" data-check={check.id}><StartScreen check={check} /></div>
      <noscript><div className="wrap"><p className="note">The check needs JavaScript, because your answers are worked out in your browser and never sent to us. Our <a href="/guides">guides</a> work without it.</p></div></noscript>
      <section className="part is-tint more-checks"><div className="wrap"><h2>Other checks</h2><div className="part-body"><CheckList without={check.id} /></div></div></section>
    </>
  ),
});

/* ---------- Sample report ---------- */

const sample: Page = {
  path: '/sample-report',
  title: 'Sample security report',
  description: 'See what a Founder Security action plan looks like: where a fictional business stands, what to fix first and how to do it.',
  body: (
    <>
      <Opening title="What you’ll get" lead="Larkrise Bookings isn’t a real business. We made it up, along with everyone in it, so you can see a whole report before you start.">
        <div className="row"><a className="button" href="/check">Get your own, free</a><button type="button" className="button is-plain" id="sample-pdf" hidden>Download this one as a PDF</button></div>
        <p className="error" id="sample-error" role="alert" hidden />
      </Opening>
      <div className="wrap sheet"><ReportView report={buildReport('action-plan', sampleWorkspace(), SAMPLE_DAY)} headingLevel="h2" /></div>
      <Closing title="Yours takes three minutes" text="Answer yes, no or not sure. You don’t need to sign up to see the result or download it." />
    </>
  ),
};

/* ---------- Guides ---------- */

const Block = ({ block }: { block: GuideBlock }) => {
  if ('p' in block) return <p>{block.p}</p>;
  if ('warn' in block) return <p className="note">{block.warn}</p>;
  if ('steps' in block) return <ol>{block.steps.map((s) => <li key={s}>{s}</li>)}</ol>;
  return <ul>{block.list.map((s) => <li key={s}>{s}</li>)}</ul>;
};

const guideIndex: Page = {
  path: '/guides',
  title: 'Guides',
  description: 'Plain guides for founders who build with AI: securing your app, protecting API keys, changing developers and keeping control of your business.',
  body: (
    <>
      <Opening title="Plain answers for founders" lead="No jargon and nothing to buy. Each guide starts with the short answer." />
      <div className="wrap"><ul className="guides">
        {GUIDES.map((g) => <li key={g.slug}><h2><a href={`/guides/${g.slug}`}>{g.title}</a></h2><p>{g.short}</p></li>)}
      </ul></div>
      <Closing title="Rather be told where to start?" text="The free check looks at your answers and picks the three things to do first." />
    </>
  ),
};

const guidePages: Page[] = GUIDES.map((g) => {
  const check = checkById(g.check)!;
  return {
    path: `/guides/${g.slug}`,
    title: g.title,
    description: g.description,
    body: (
      <article className="guide">
        <header className="opening"><div className="wrap"><p><a href="/guides">Guides</a></p><h1>{g.title}</h1><p className="lead">{g.short}</p></div></header>
        <div className="wrap guide-body">
          {g.sections.map((s) => (
            <section key={s.title}>
              <h2>{s.title}</h2>
              {/* oxlint-disable-next-line react/no-array-index-key -- fixed text in a fixed order */}
              {s.blocks.map((b, i) => <Block key={i} block={b} />)}
              {s.read && <ul className="reads">{s.read.map((r) => <li key={r.url}><a href={r.url} rel="noopener">{r.label}</a></li>)}</ul>}
            </section>
          ))}
          <aside>
            <h2>{check.question}</h2>
            <p>{check.intro}</p>
            <a className="button" href={check.path}>Start the {check.name}</a>
          </aside>
          <p className="quiet">Last checked {formatDay(g.reviewed)}. Services change their settings pages often. If a step doesn’t match what you see, follow the service’s own instructions.</p>
        </div>
      </article>
    ),
  };
});

/* ---------- Contact ---------- */

const contact: Page = {
  path: '/contact',
  title: 'Book a consultation',
  description: 'Tell us what you’ve built and what’s worrying you. A person will reply by email to agree a time to talk.',
  body: (
    <>
      <Opening title="Talk to a person" lead="Tell us what you’ve built and what’s worrying you. We’ll reply by email, and agree a time to talk if you’d like one." />
      <div className="wrap contact">
        <form id="contact" noValidate>
          <fieldset className="kinds">
            <legend>What would you like?</legend>
            <label className="choice"><input type="radio" name="kind" value="consultation" defaultChecked />A consultation, or a quote for a review</label>
            <label className="choice"><input type="radio" name="kind" value="question" />An answer to a question</label>
            <label className="choice"><input type="radio" name="kind" value="agency" />To talk about my agency</label>
            <label className="choice"><input type="radio" name="kind" value="waitlist" />To join a waiting list</label>
          </fieldset>
          <div className="field"><label htmlFor="c-name">Your name</label><input className="input" id="c-name" name="name" autoComplete="name" maxLength={120} required /><p className="error" id="c-name-error" hidden /></div>
          <div className="field"><label htmlFor="c-email">Your email address</label><input className="input" id="c-email" name="email" type="email" autoComplete="email" maxLength={200} required /><p className="error" id="c-email-error" hidden /></div>
          <div className="field"><label htmlFor="c-company">Your business, if it has a name yet</label><input className="input" id="c-company" name="company" autoComplete="organization" maxLength={120} /><p className="error" id="c-company-error" hidden /></div>
          <div className="field">
            <label htmlFor="c-message">What have you built, and what’s on your mind?</label>
            <p className="hint" id="c-message-hint">Please don’t include passwords, keys or anything about your customers.</p>
            <textarea className="area" id="c-message" name="message" maxLength={2000} rows={6} aria-describedby="c-message-hint" /><p className="error" id="c-message-error" hidden />
          </div>
          <div className="field" id="c-when"><label htmlFor="c-timing">When could you talk?</label><p className="hint" id="c-timing-hint">For example, weekday mornings, UK time.</p><input className="input" id="c-timing" name="timing" maxLength={160} aria-describedby="c-timing-hint" /><p className="error" id="c-timing-error" hidden /></div>
          <div className="trap" aria-hidden="true"><label htmlFor="c-website">Leave this empty</label><input id="c-website" name="website" tabIndex={-1} autoComplete="off" /></div>
          <p className="error" id="contact-error" role="alert" hidden />
          <div className="row"><button className="button" type="submit">Send</button></div>
          <p className="quiet">We’ll use this to reply to you and for nothing else. We delete it after 12 months. <a href="/privacy">Privacy</a></p>
          <noscript><p className="note">This form needs JavaScript.{brand.email.contact ? ` You can also write to ${brand.email.contact}.` : ''}</p></noscript>
        </form>
        <div id="contact-done" tabIndex={-1} hidden>
          <h2>Thank you. We’ve got it.</h2>
          <p>A person will read this and reply by email.</p>
          <p>While you wait, the <a href="/check">free check</a> will give us both a better starting point. It takes under three minutes.</p>
        </div>
        <aside id="contact-tips">
          <h2>It helps if you can tell us</h2>
          <ul className="plain-list">
            <li>What your application does and who uses it</li>
            <li>Which tools you built it with, such as Lovable, Replit or Cursor</li>
            <li>Whether it’s live, and whether it takes payments</li>
            <li>Who else has access to it</li>
          </ul>
          {brand.email.contact && <p>Rather write to us? <a href={`mailto:${brand.email.contact}`}>{brand.email.contact}</a></p>}
        </aside>
      </div>
    </>
  ),
};

/* ---------- Not found ---------- */

const missing: Page = {
  path: '/404',
  title: 'Page not found',
  description: 'That page doesn’t exist.',
  hidden: true,
  body: (
    <Opening title="We can’t find that page" lead="It may have moved, or the address may have been typed wrongly.">
      <ul className="plain-list"><li><a href="/">Go to the home page</a></li><li><a href="/check">Start the free check</a></li><li><a href="/app">Open your account</a></li></ul>
    </Opening>
  ),
};

export const learn: Page[] = [...CHECKS.map(checkPage), sample, guideIndex, ...guidePages, contact, missing];
