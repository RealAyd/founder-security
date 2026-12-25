import { useState } from 'react';
import { type Check, CHECKS } from '../shared/assessment/checks.ts';
import { type Answers, evaluate, gapStatement, notAsked } from '../shared/assessment/engine.ts';
import { AREAS, type Context, EFFORTS, type Gap, type HelpOffer, STATUS } from '../shared/assessment/types.ts';
import { plural } from '../shared/dates.ts';
import { OFFERS } from '../shared/plans.ts';
import { checkReport } from '../shared/reports.ts';
import { Icon, StatusLabel } from '../ui/icons.tsx';

const HELP: Record<HelpOffer, { text: string; link: [string, string] }> = {
  essentials: { text: `${OFFERS.essentials.name} gives you a register and checklists for this, ${OFFERS.essentials.price} once.`, link: ['/pricing#essentials', 'See what it includes'] },
  secure: { text: `We can work through this with you in ${OFFERS.secure.name}, ${OFFERS.secure.price} once.`, link: ['/pricing#secure', 'See what it includes'] },
  review: { text: `This needs a person to look at your application. Reviews start from ${OFFERS.review.price.replace('From ', '')}.`, link: ['/services/founders', 'What a review covers'] },
  quote: { text: 'We can do this with you. The price depends on how much there is.', link: ['/contact', 'Ask for a quote'] },
};

const TOP: Record<number, string> = { 1: 'Your most important action', 2: 'Your two most important actions', 3: 'Your three most important actions' };

function Action({ gap, change }: { gap: Gap; change: (id: string) => void }) {
  const { question: q } = gap;
  const help = HELP[q.gap.help];
  return (
    <div className="gap">
      <p><strong>{gapStatement(gap)}</strong> {q.gap.why}</p>
      <h4>How to do it yourself</h4>
      <ol>{q.gap.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <dl className="gap-facts">
        <div><dt>How long it takes</dt><dd>{EFFORTS[q.gap.effort]}</dd></div>
        <div><dt>How we can help</dt><dd>{help.text} <a href={help.link[0]}>{help.link[1]}</a></dd></div>
      </dl>
      <button type="button" className="link no-print" onClick={() => change(q.id)}>Change my answer</button>
    </div>
  );
}

export function Results({ check, answers, context, change, clear }: { check: Check; answers: Answers; context: Context; change: (id: string) => void; clear: () => void }) {
  const [pdf, setPdf] = useState<'idle' | 'working' | 'failed'>('idle');
  const result = evaluate(answers, context, check.questions);
  const rest = result.gaps.slice(result.top.length);
  const areas = result.areas.filter((a) => a.status !== 'not_asked');
  const leftOut = notAsked(result);

  const download = async () => {
    setPdf('working');
    try {
      const { downloadPdf } = await import('../ui/pdf.ts');
      await downloadPdf(checkReport(check, answers, context), 'security-action-plan');
      setPdf('idle');
    } catch {
      setPdf('failed');
    }
  };

  return (
    <div className="results">
      <header className="opening"><div className="wrap">
        <h1 tabIndex={-1}>{result.gaps.length ? 'Here’s where you stand' : 'Nothing in your answers needs fixing'}</h1>
        <p className="lead">{result.gaps.length ? `You answered ${plural(result.answered, 'question')}. We found ${plural(result.gaps.length, 'thing')} to act on.` : `You answered ${plural(result.answered, 'question')} and you’re in good shape on all of them.`}</p>
        <p className="note">This is based only on your answers. Nobody has tested your application, so it can’t tell you that it’s secure.</p>
      </div></header>

      <section className="part"><div className="wrap"><h2>Area by area</h2><div className="part-body">
        <table className="cells standing">
          <thead><tr><th scope="col">Area</th><th scope="col">Status</th><th scope="col">What it’s based on</th></tr></thead>
          <tbody>{areas.map((a) => <tr key={a.area}><th scope="row">{AREAS[a.area].label}<span className="hint">{AREAS[a.area].short}</span></th><td data-label="Status"><StatusLabel tone={a.status}>{STATUS[a.status].label}</StatusLabel></td><td data-label="Based on">{a.summary}</td></tr>)}</tbody>
        </table>
        {leftOut && <p className="quiet">{leftOut}</p>}
      </div></div></section>

      {result.top.length > 0 && (
        <section className="part is-tint"><div className="wrap"><h2>{TOP[result.top.length]}</h2><div className="part-body">
          <ol className="tops">{result.top.map((g) => <li key={g.question.id}><h3>{g.question.gap.title}</h3><Action gap={g} change={change} /></li>)}</ol>
        </div></div></section>
      )}

      <section className="part next no-print"><div className="wrap"><h2>What would you like to do?</h2><div className="part-body">
        <ul className="ways">
          <li><h3>Fix it myself</h3><p>Make a free account. We’ll bring this plan across, so you can tick things off and add the accounts you use.</p><a className="button" href="/app/start">Keep my plan, free</a></li>
          <li><h3>See what a stranger can see</h3><p>Your answers are what you know. Put in your website’s address and we’ll look at it from the outside.</p><a className="button is-plain" href="/website-check">Check my website, free</a></li>
          <li><h3>Get help securing my business</h3><p>{OFFERS.secure.name}. We go through it with you, and you type every password yourself. {OFFERS.secure.price} once.</p><a className="button is-plain" href="/app/start?plan=secure">Get {OFFERS.secure.name}</a></li>
          <li><h3>Have my application reviewed</h3><p>A person examines it and shows you what they found. {OFFERS.review.price}.</p><a className="button is-plain" href="/contact">Request a professional review</a></li>
          <li>
            <h3>Take my plan with me</h3><p>Everything on this page as a PDF. It’s made in your browser, so we don’t see it.</p>
            <button type="button" className="button is-plain" onClick={download} aria-disabled={pdf === 'working'}><Icon name="file" />{pdf === 'working' ? 'Making your PDF' : 'Download my action plan'}</button>
            {pdf === 'failed' && <p className="error" role="alert">The PDF couldn’t be made. Try again, or print this page instead.</p>}
          </li>
        </ul>
      </div></div></section>

      {rest.length > 0 && (
        <section className="part is-tint"><div className="wrap"><h2>Then work through these</h2><div className="part-body">
          <div className="folds">{rest.map((g) => <details key={g.question.id}><summary><span>{g.question.gap.title}</span><Icon name="down" /></summary><Action gap={g} change={change} /></details>)}</div>
        </div></div></section>
      )}
      {result.strengths.length > 0 && (
        <section className="part"><div className="wrap"><h2>Already in place</h2><div className="part-body"><ul className="ticks">{result.strengths.map((q) => <li key={q.id}>{q.ok}</li>)}</ul></div></div></section>
      )}
      <section className="part no-print"><div className="wrap"><h2>Your answers</h2><div className="part-body">
        <p>They’re saved in this browser and nowhere else, so you can come back to this page. On a shared computer, clear them when you’ve finished.</p>
        <div className="row"><button type="button" className="link" onClick={clear}>Clear my answers</button><a href={CHECKS.find((c) => c.id !== check.id)!.path}>Try another check</a></div>
      </div></div></section>
    </div>
  );
}
