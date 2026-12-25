import { useState } from 'react';
import { dayOf, formatDay, listOf, plural } from '../shared/dates.ts';
import { OFFERS } from '../shared/plans.ts';
import type { Clue } from '../shared/watch/proof.ts';
import { websiteReport } from '../shared/watch/report.ts';
import { grouped, headline, LIMITS, NOT_PROOF, together, urgency } from '../shared/watch/results.ts';
import { ADDRESS_STATE, DEEPER_STEPS, HOW, type StepId, STEP_IDS, STEPS } from '../shared/watch/types.ts';
import { Icon } from '../ui/icons.tsx';
import { CoverItAll, onlyThisOne, ProveIt } from '../ui/prove.tsx';
import type { SavedWebsite } from '../ui/saved-website.ts';
import { SiteProblemFold } from '../ui/site-problem.tsx';
import { Terrace } from '../ui/terrace.tsx';
import { onlyThatOne, type Unfinished } from '../ui/try-doors.ts';

type Props = {
  check: SavedWebsite;
  /** The doors being tried at this moment. */
  trying: StepId[];
  /** What wasn't finished, and why. */
  trouble: Unfinished | null;
  look: () => Promise<Clue | null>;
  /** Starts again from nothing. */
  again: () => void;
  /** Goes on from where it got to. */
  finish: () => void;
  /** Checks this one in its place. */
  instead: (host: string) => void;
  /** Clears this away and goes back to the box, with these words in it. */
  change: (words?: string) => void;
};

export function Results({ check, trying, trouble, look, again, finish, instead, change }: Props) {
  const [pdf, setPdf] = useState<'idle' | 'working' | 'failed'>('idle');
  const { host, steps } = check;
  const problems = STEP_IDS.flatMap((s) => steps[s]?.problems ?? []);
  const found = together(...STEP_IDS.map((s) => steps[s]?.found ?? []));
  const notes = [...new Set(STEP_IDS.flatMap((s) => steps[s]?.notes ?? []))];
  const addresses = steps.addresses?.addresses ?? [];
  const busy = trying.length > 0;
  // With the code gone, they need to see it again to put it back.
  const stopped = trouble !== null && !onlyThatOne(trouble.why) && trouble.why.code !== 'not_proved';
  // Nothing found behind some of the doors isn't the same as nothing found.
  const verdict = trouble && !problems.length ? `We didn’t finish looking at ${host}` : headline(problems);
  const deeper = DEEPER_STEPS.some((s) => steps[s]);
  const groups = grouped(problems);
  const first = groups[0]?.problems[0];
  const movedTo = steps.front?.facts.movedTo;
  const keeper = found.find((f) => f.how === 'records')?.name ?? found.find((f) => f.how === 'registrar')?.name;

  const download = async () => {
    setPdf('working');
    try {
      const { downloadPdf } = await import('../ui/pdf.ts');
      await downloadPdf(websiteReport({ host, steps, problems, found, addresses }, dayOf(check.at)), 'website-check');
      setPdf('idle');
    } catch { setPdf('failed'); }
  };

  return (
    <div className="results">
      <header className="opening site-top"><div className="wrap">
        <h1 tabIndex={-1}>{busy ? `Looking at ${host}` : verdict}</h1>
        <p className="lead">{busy ? `${listOf(trying.map((s, i) => (i ? `${STEPS[s].doing.charAt(0).toLowerCase()}${STEPS[s].doing.slice(1)}` : STEPS[s].doing)))}.` : `${host}, looked at on ${formatDay(check.at)}. ${urgency(problems)}`}</p>
        <p className="sr" role="status">{busy ? '' : `${trouble ? '' : 'Finished. '}${verdict}.`}</p>
        <Terrace check={{ steps, problems, proved: Boolean(check.proof), trying }} />
        {trouble && <div className="note is-error" role="alert"><p>{trouble.why.message}</p><button type="button" className="link" onClick={finish}>Try again</button></div>}
        {!busy && !check.proof && !stopped && check.code && <div className="row next-step"><a className="button" href="#prove">Show us it’s yours</a><span>Then we’ll try the other five doors.</span></div>}
        {movedTo && !busy && <div className="note"><p>{host} sends people on to {movedTo}, so that’s the one to look at.</p><button type="button" className="link" onClick={() => instead(movedTo)}>Check {movedTo} instead</button></div>}
        {!busy && problems.some((p) => p.rule === 'no-address') && <div className="note is-warning"><p>{host} doesn’t lead anywhere. Is it spelled right?</p><button type="button" className="link" onClick={() => change(host)}>Change the address</button></div>}
        {!busy && <p className="note">{NOT_PROOF}</p>}
      </div></header>

      {groups.map((g, i) => (
        <section key={g.id} className={`part${i % 2 ? ' is-tint' : ''}`}><div className="wrap">
          <div><h2>{g.label}</h2><p className="quiet">{g.meaning}</p></div>
          <div className="part-body"><div className="founds">{g.problems.map((p) => <SiteProblemFold key={`${p.rule} ${p.key}`} problem={p} host={host} open={p === first} />)}</div></div>
        </div></section>
      ))}

      {!busy && !check.proof && !stopped && check.code && (
        <section className="part is-board no-print" id="prove"><div className="wrap">
          <div><h2>Now look behind the other five doors</h2><p>Settings files, keys in your code, your customers’ records. We only look for those when the owner asks us to.</p><p>So first, show us that {host} is yours by putting a short code on it.</p></div>
          <div className="part-body"><ProveIt code={check.code} domain={check.domain} host={host} borrowed={check.borrowed} keeper={keeper} look={look} /></div>
        </div></section>
      )}
      {!busy && !stopped && onlyThisOne(check) && (
        <section className="part is-board no-print" id="cover"><div className="wrap">
          <div><h2>Now cover the rest of {check.domain}</h2><p>The line on your page only shows that {host} is yours. There may be test copies and forgotten sites at other addresses under {check.domain}.</p><p>Add this record, and we’ll look for them.</p></div>
          <div className="part-body"><CoverItAll code={check.code} domain={check.domain} keeper={keeper} look={look} /></div>
        </div></section>
      )}

      {found.length > 0 && !busy && (
        <section className="part"><div className="wrap"><h2>{plural(found.length, 'account')} behind your website</h2><div className="part-body">
          <p>We worked these out from what your website and your domain already show. Somebody holds the key to each one. Do you know who?</p>
          <dl className="pairs">{found.map((f) => <div key={`${f.id} ${f.name}`}><dt>{f.name}</dt><dd>{HOW[f.how]}.</dd></div>)}</dl>
          <p><a href="/check/digital-ownership">Find out which of them you control</a></p>
        </div></div></section>
      )}

      {addresses.length > 0 && !busy && (
        <section className="part is-tint"><div className="wrap"><h2>Other addresses under your domain</h2><div className="part-body">
          <p>These are in public records, so anybody can find them.</p>
          <dl className="pairs">{addresses.map((a) => <div key={a.name}><dt>{a.name}</dt><dd>{ADDRESS_STATE[a.state]}.</dd></div>)}</dl>
        </div></div></section>
      )}

      {!busy && (
        <>
          <section className="part next no-print"><div className="wrap"><h2>What would you like to do?</h2><div className="part-body">
            <ul className="ways">
              <li><h3>Have us keep looking</h3><p>Websites change, and so do the ways into them. Make a free account and we’ll look at {host} again every day, and tell you when something’s different.</p><a className="button" href="/app/websites">Watch my website, free</a></li>
              <li>
                <h3>Take this with me</h3><p>Everything on this page as a PDF, with the steps to put it right. It’s made in your browser.</p>
                <button type="button" className="button is-plain" onClick={download} aria-disabled={pdf === 'working'}><Icon name="file" />{pdf === 'working' ? 'Making your PDF' : 'Download my results'}</button>
                {pdf === 'failed' && <p className="error" role="alert">The PDF couldn’t be made. Try again, or print this page instead.</p>}
              </li>
              <li><h3>Have a person look</h3><p>A program can’t tell whether one customer can open another’s order. A reviewer can. {OFFERS.review.price}.</p><a className="button is-plain" href="/contact">Request a professional review</a></li>
            </ul>
          </div></div></section>
          <section className="part is-tint"><div className="wrap"><h2>What we didn’t see</h2><div className="part-body">
            {notes.length > 0 && <><p>On {host}:</p><ul className="plain-list">{notes.map((n) => <li key={n}>{n}</li>)}</ul></>}
            <p>No check like this one can see:</p>
            <ul className="plain-list">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
          </div></div></section>
          <section className="part no-print"><div className="wrap"><h2>These results</h2><div className="part-body">
            <p>They’re saved in this browser and nowhere else, so you can come back to this page. On a shared computer, clear them when you’ve finished.</p>
            <div className="row"><button type="button" className="button is-plain" onClick={again}>Look again{deeper ? ' at everything' : ''}</button><button type="button" className="link" onClick={() => change()}>Clear this and check another website</button></div>
          </div></div></section>
        </>
      )}
    </div>
  );
}
