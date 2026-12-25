import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { CATEGORY_IDS } from '../../shared/catalogue/categories.ts';
import { dayOf, formatDay, plural } from '../../shared/dates.ts';
import type { Workspace } from '../../shared/model.ts';
import { PLANS } from '../../shared/plans.ts';
import { holder, isOpen } from '../../shared/tasks.ts';
import { seenAs, websiteInput } from '../../shared/watch/inputs.ts';
import type { Clue } from '../../shared/watch/proof.ts';
import { websiteReport } from '../../shared/watch/report.ts';
import { grouped, headline, inRegister, isNew, lastLooked, LIMITS, NOT_PROOF, urgency } from '../../shared/watch/results.ts';
import { ASKS_WHO, ruleOf, wordsFor } from '../../shared/watch/rules.ts';
import { ADDRESS_STATE, DEEPER_STEPS, type Found, HOW, needsDoing, type SiteProblem, type StepId, STEP_IDS, STEPS, stepsFor, toSeeAgain, type Website } from '../../shared/watch/types.ts';
import { Icon } from '../../ui/icons.tsx';
import { CoverItAll, onlyThisOne, ProveIt } from '../../ui/prove.tsx';
import { readWebsite, type SavedWebsite } from '../../ui/saved-website.ts';
import { SiteProblemFold } from '../../ui/site-problem.tsx';
import { Terrace } from '../../ui/terrace.tsx';
import { tryDoors, type Unfinished } from '../../ui/try-doors.ts';
import { asProblem } from '../api.ts';
import { ActButton, Button, Problem, say, Toggle, useAct } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, FormBox, TextField, useForm } from '../parts/form.tsx';
import { Empty, Facts, NotThere, Page, Sect } from '../parts/page.tsx';
import { DialogButton, When } from '../parts/records.tsx';
import { bringWebsite, EmailsToggle, WebsiteLines } from '../parts/websites.tsx';
import { useInside } from '../session.tsx';

const LIST = { to: '/app/websites', label: 'Websites' };

/* ---------- The list ---------- */

export function Websites() {
  const { ws, can } = useInside();
  const [saved] = useState(readWebsite);
  const has = ws.websites.length;
  const most = PLANS[ws.business.plan].websites;
  const offer = saved && has < most && !ws.websites.some((w) => w.host === saved.host) ? saved : null;
  return (
    <Page title="Websites" intro={<p>We look at each one from outside, the way a stranger would. Show us it’s yours, and we try every door.</p>}>
      {can.manage && offer && <BringIn site={offer} />}
      {has > 0 && <Sect title={has === 1 ? 'Your website' : 'Your websites'}><WebsiteLines /></Sect>}
      {!can.manage ? !has && <Empty title="No websites yet">An owner or administrator can add one.</Empty>
        : has < most ? <Sect title={has ? 'Add another' : 'Add your website'}><AddWebsite /></Sect>
        : <Sect title="Add another"><p>{ws.business.plan === 'free' ? <>The free plan covers one website. <Link to="/app/settings/billing">Founder Essentials covers {PLANS.essentials.websites}</Link>.</> : `You can have up to ${most}. Take one off the list to make room.`}</p></Sect>}
    </Page>
  );
}

const addInput = websiteInput.pick({ address: true });
function AddWebsite() {
  const { change } = useInside();
  const navigate = useNavigate();
  const form = useForm(addInput, { address: '' }, async (v) => { const id = await change('POST', '/websites', v); void navigate(`/app/websites/${id}`); });
  return (
    <FormBox form={form} button="Check it" working="Looking it up">
      <TextField form={form} name="address" label="Your website’s address" type="url" autoComplete="url" hint="Only add a website that’s yours, or that you’ve been asked to look after. We look, and never change anything." />
    </FormBox>
  );
}

function BringIn({ site }: { site: SavedWebsite }) {
  const { change } = useInside();
  const navigate = useNavigate();
  return (
    <div className="note is-good stack">
      <p>You checked {site.host} in this browser on {formatDay(site.at)}. Add it here, and we’ll look at it every day.</p>
      <ActButton small done={`${site.host} added`} work={async () => {
        const id = await bringWebsite(site, (path, body, options) => change('POST', path, body, options));
        void navigate(`/app/websites/${id}`);
      }}>Add {site.host}</ActButton>
    </div>
  );
}

/* ---------- One website ---------- */

export function OneWebsite() {
  const { ws } = useInside();
  const { id } = useParams();
  const site = ws.websites.find((w) => w.id === id);
  return site ? <TheWebsite key={site.id} site={site} /> : <NotThere what="That website" back="/app/websites" />;
}

/** Tries the doors, a few at a time, and keeps the page up to date as each answer comes back. */
function useLooks(site: Website) {
  const { ws, can, change } = useInside();
  const client = useQueryClient();
  const [trying, setTrying] = useState<StepId[]>([]);
  const [stopped, setStopped] = useState<Unfinished | null>(null);
  const busy = useRef(new Set<StepId>());
  const tried = useRef(new Set<StepId>());
  const path = `/websites/${site.id}`;
  const key = ['workspace', ws.business.id];
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const run = async (wanted: readonly StepId[]) => {
    const steps = wanted.filter((s) => !busy.current.has(s));
    if (!steps.length) return;
    for (const s of steps) { busy.current.add(s); tried.current.add(s); }
    setStopped(null);
    const unfinished = await tryDoors(steps, async (step) => {
      setTrying((t) => [...t, step]);
      try { await change('POST', `${path}/check`, { step }); } finally { setTrying((t) => t.filter((s) => s !== step)); }
    }, asProblem);
    for (const s of steps) busy.current.delete(s);
    // Side by side, an older answer can be the last to arrive.
    await client.invalidateQueries({ queryKey: key });
    // If the code went while we were looking, the page says so itself, once it's up to date.
    if (unfinished?.why.code !== 'not_proved') setStopped(unfinished);
  };

  // Whatever hasn't been looked at yet is looked at now, without being asked. The code may be found on the way, and then there's more.
  // If one goes wrong, the page says so, and it's for them to try again.
  const missing = can.manage ? stepsFor(site).filter((s) => !site.steps[s]).join() : '';
  const start = useRef(run);
  useEffect(() => { start.current = run; });
  useEffect(() => { if (missing) void start.current((missing.split(',') as StepId[]).filter((s) => !tried.current.has(s))); }, [missing]);

  /** Goes on to the other five as soon as the code is there. */
  const prove = async (): Promise<Clue | null> => {
    try { await change('POST', `${path}/proof`, {}); } catch (error) {
      const no = asProblem(error);
      if (no.code === 'no_code') return no.fields.clue as Clue;
      throw no;
    }
    // The line on the page is still there, so that's what we found. They were asking about the record.
    if (site.proof === 'page' && client.getQueryData<Workspace>(key)?.websites.find((w) => w.id === site.id)?.proof === 'page') return 'no_record';
    say(site.proof ? 'Found your record' : 'Found your code');
    window.scrollTo({ top: 0 });
    document.querySelector('h1')?.focus({ preventScroll: true });
    void run(DEEPER_STEPS);
    return null;
  };

  /** Looks at one thing again, and says whether it's still there. */
  const again = async (p: SiteProblem): Promise<string | null> => {
    const steps = toSeeAgain(ruleOf(p).step);
    setTrying((t) => [...t, ...steps]);
    try { for (const step of steps) await change('POST', `${path}/check`, { step }); } finally { setTrying((t) => t.filter((s) => !steps.includes(s))); }
    const now = client.getQueryData<Workspace>(key);
    if (now?.problems.find((x) => x.id === p.id)?.fixedAt) return null;
    const last = now?.websites.find((w) => w.id === site.id)?.steps[steps.at(-1)!];
    return last?.outcome === 'couldnt' ? last.notes.join(' ') : 'We looked again just now, and it’s still there. Some changes take up to an hour to reach everybody.';
  };
  return { trying, stopped, run, prove, again };
}

function TheWebsite({ site }: { site: Website }) {
  const { ws, can, today, change } = useInside();
  const navigate = useNavigate();
  const { trying, stopped, run, prove, again } = useLooks(site);
  const linked = useLocation().hash.slice(1);
  // Arriving from a notification or the action plan puts what it's about in view, already open.
  useEffect(() => { if (linked) document.getElementById(linked)?.scrollIntoView(); }, [linked]);

  const { host, steps, addresses, facts } = site;
  const all = ws.problems.filter((p) => p.websiteId === site.id);
  const open = all.filter(needsDoing);
  const left = all.filter((p) => p.acceptedAt && !p.fixedAt);
  const gone = all.filter((p) => p.fixedAt).sort((a, b) => b.fixedAt!.localeCompare(a.fixedAt!));
  const at = lastLooked(site);
  const busy = trying.length > 0;
  const lost = !site.proof && DEEPER_STEPS.some((s) => steps[s]);
  const verdict = open.length ? `${headline(open)}. ${urgency(open)}` : stopped ? 'We didn’t finish looking.' : left.length ? 'There’s nothing else to put right.' : `${headline([])}.`;
  const notes = [...new Set(STEP_IDS.flatMap((s) => steps[s]?.notes ?? []))];
  const keeper = (site.found.find((f) => f.how === 'records') ?? site.found.find((f) => f.how === 'registrar'))?.name;
  const domain = ([['Registered with', facts.registrar], ['Runs out on', facts.expiresOn && formatDay(facts.expiresOn)], ['Records kept at', facts.nameservers?.join(', ')], ['Email goes to', facts.mail?.join(', ')]] as const).filter(([, words]) => words);
  const pdf = async () => { const { downloadPdf } = await import('../../ui/pdf.ts'); await downloadPdf(websiteReport({ host, steps, problems: open, found: site.found, addresses }, dayOf(at ?? undefined)), 'website-check'); };

  return (
    <Page title={host} own back={LIST}
      intro={<><p>{busy ? 'We’re looking at it now.' : verdict}</p>{at && <p className="quiet">Last looked at <When at={at} />. {site.watch ? 'We look again every day.' : 'We don’t look again unless you ask.'}</p>}</>}
      actions={can.manage && <><Button busy={busy} onClick={() => void run(stepsFor(site))}>{busy ? 'Checking' : 'Check again'}</Button><ActButton look="plain" work={pdf} done="PDF saved to your downloads"><Icon name="file" />Download as a PDF</ActButton></>}>
      <div className="stack is-roomy">
        <p className="sr" role="status">{busy ? '' : at && `${stopped ? '' : 'Finished. '}${verdict}`}</p>
        <Terrace check={{ steps, problems: open, left, proved: Boolean(site.proof), trying }} />
        {stopped && <div className="note is-error stack" role="alert"><p>{stopped.why.message}</p><Button look="link" onClick={() => void run(stopped.left)}>Try again</Button></div>}
        {!busy && facts.movedTo && <MovedOn from={host} to={facts.movedTo} />}
        {lost ? <p className="note is-warning">Your code isn’t on {host} any more, so we’ve stopped looking behind the last five. What we found there before is still below. {can.manage && <a href="#prove">Put your code back</a>}</p>
          : !site.proof && !busy && (can.manage ? <div className="row next-step"><a className="button" href="#prove">Show us it’s yours</a><span>Then we’ll try the other five doors.</span></div> : <p className="quiet">An owner or administrator can show us it’s yours, and then we’ll try the other five.</p>)}
      </div>

      {grouped(open).map((g) => (
        <Sect key={g.id} title={g.label} note={g.meaning}>
          <div className="founds">{g.problems.map((p) => <OneProblem key={p.id} p={p} site={site} open={p.id === linked} fresh={isNew(p, site, today)} again={again} />)}</div>
        </Sect>
      ))}

      {can.manage && !site.proof && site.code && (
        <Sect id="prove" title={lost ? 'Put your code back' : 'Show us it’s yours'} note="Settings files, keys in your code, your customers’ records. We only look for those when the owner asks us to.">
          <ProveIt code={site.code} domain={site.domain} host={host} borrowed={site.borrowed} keeper={keeper} look={prove} />
        </Sect>
      )}
      {can.manage && onlyThisOne(site) && (
        <Sect id="cover" title={`Cover the rest of ${site.domain}`} note={`The line on your page only shows that ${host} is yours. Add this record, and we’ll look for test copies and forgotten sites under ${site.domain} too.`}>
          <CoverItAll code={site.code} domain={site.domain} keeper={keeper} look={prove} />
        </Sect>
      )}

      {site.found.length > 0 && <Behind found={site.found} />}

      {addresses.length > 0 && (
        <Sect title="Other addresses" note={`Under ${site.domain}. They’re in public records, so anybody can find them.`}>
          <Facts items={addresses.map((a) => [a.name, `${ADDRESS_STATE[a.state]}.`] as const)} />
        </Sect>
      )}
      {!site.borrowed && domain.length > 0 && <Sect title="Your domain" note={`What the public records say about ${site.domain}.`}><Facts items={domain} /></Sect>}

      {left.length > 0 && (
        <Sect title="Left as they are" note="You decided to live with these. If one gets worse, we’ll bring it back.">
          <ul className="tasks">{left.map((p) => (
            <li key={p.id} id={p.id}>
              <h3>{wordsFor(p, host).title}</h3>
              <p>“{p.acceptedNote}”</p><p className="quiet">{p.acceptedBy}, {formatDay(p.acceptedAt, 'short')}</p>
              {can.manage && <div className="row"><ActButton look="link" done="Back on the list" work={() => change('POST', `/problems/${p.id}/reopen`, {})}>Put it back on the list</ActButton></div>}
            </li>
          ))}</ul>
        </Sect>
      )}
      {gone.length > 0 && <PutRight gone={gone} host={host} />}

      <Sect title="What we didn’t see">
        {notes.length > 0 && <><p>On {host}:</p><ul className="plain-list">{notes.map((n) => <li key={n}>{n}</li>)}</ul></>}
        <p>No check like this one can see:</p>
        <ul className="plain-list">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
        <p className="note">{NOT_PROOF}</p>
      </Sect>

      {can.manage && (
        <>
          <Sect title="Every day" id="every-day" note="There’s no charge for this at the moment. We’ll tell you before that changes.">
            <Toggle on={site.watch} label={`Look at ${host} every day`} hint="We go over everything above again. If something’s new, or has been put right, we tell you in your notifications." done="Saved" save={(watch) => change('PATCH', `/websites/${site.id}`, { watch })} />
            <EmailsToggle />
            <p className="quiet">We look once a day, so this won’t tell you the moment your website goes down.</p>
          </Sect>
          <Sect title="Take it off the list">
            <p>We stop looking, and delete what we found. Nothing on your website changes.</p>
            <div className="row"><AskFirst look="plain" small label="Take it off" title={`Take ${host} off your list?`} confirm="Take it off" done="Taken off your list" work={async () => { await change('DELETE', `/websites/${site.id}`); void navigate('/app/websites'); }}><p>What we found, what’s been put right and your reasons for leaving things all go. The jobs about it leave your action plan too.</p>{site.proof && <p>Take our code off your website or its domain as well. While it’s there, it still shows us the website is yours.</p>}</AskFirst></div>
          </Sect>
        </>
      )}
    </Page>
  );
}

/** Some addresses only send people on. The one they arrive at is the one worth watching. */
function MovedOn({ from, to }: { from: string; to: string }) {
  const { ws, can, change } = useInside();
  const navigate = useNavigate();
  const there = ws.websites.find((w) => w.host === to);
  const room = ws.websites.length < PLANS[ws.business.plan].websites;
  return (
    <div className="note stack">
      <p>{from} sends people on to {to}, so that’s the one to look at.{!there && !room && ` Take ${from} off your list, then add ${to}.`}</p>
      {there ? <Link to={`/app/websites/${there.id}`}>Open {to}</Link> : can.manage && room && <ActButton look="link" done={`${to} added`} work={async () => { const id = await change('POST', '/websites', { address: to }); void navigate(`/app/websites/${id}`); }}>Add {to}</ActButton>}
    </div>
  );
}

/* ---------- One thing that's wrong ---------- */

function OneProblem({ p, site, open, fresh, again }: { p: SiteProblem; site: Website; open: boolean; fresh: boolean; again: (p: SiteProblem) => Promise<string | null> }) {
  const { ws, can, change } = useInside();
  const { act, busy, problem } = useAct();
  const [still, setStill] = useState('');
  const { step } = ruleOf(p);
  const task = ws.tasks.find((t) => t.ruleKey === `problem:${p.id}` && isOpen(t));
  const look = () => act(async () => {
    setStill('');
    const words = await again(p);
    if (words) { setStill(words); return; }
    say('Put right');
    // The button that was pressed has gone with it.
    document.querySelector('h1')?.focus({ preventScroll: true });
  });
  return (
    <SiteProblemFold id={p.id} problem={p} host={site.host} open={open} aside={fresh && <> <span className="count">New</span></>}>
      <p className="quiet">{dayOf(p.firstSeenAt) === dayOf(p.lastSeenAt) ? 'Seen' : 'First seen'} on {formatDay(p.firstSeenAt)}.</p>
      {can.manage && (
        <div className="row no-print">
          {(site.proof || !STEPS[step].proof) && <Button small busy={busy} onClick={() => void look()}>{busy ? 'Looking' : 'I’ve fixed it, look again'}</Button>}
          {ASKS_WHO.includes(p.rule)
            ? <ActButton small look="plain" done="We’ll remember that" work={() => change('POST', `/problems/${p.id}/leave`, { seen: seenAs(p) })}>That was us</ActButton>
            : <DialogButton small label="Leave it as it is" title="Leave it as it is?">{(close) => <LeaveForm p={p} title={wordsFor(p, site.host).title} close={close} />}</DialogButton>}
          {task && <Link to={`/app/plan?task=${task.id}`}>Give it to someone</Link>}
        </div>
      )}
      {can.manage && <p className={still ? 'note is-warning' : 'sr'} role="status">{still}</p>}
      <Problem error={problem} />
    </SiteProblemFold>
  );
}

const reasonInput = z.object({ note: z.string().trim().min(3, 'Say why, so you remember later.').max(400) });
function LeaveForm({ p, title, close }: { p: SiteProblem; title: string; close: () => void }) {
  const { change } = useInside();
  const form = useForm(reasonInput, { note: '' }, async (v) => { await change('POST', `/problems/${p.id}/leave`, { ...v, seen: seenAs(p) }); close(); }, 'Left as it is');
  return (
    <FormBox form={form} button="Leave it as it is" cancel={close}>
      <p>“{title}” will stop counting, and we’ll keep your reason beside it. If it gets worse, we’ll bring it back.</p>
      <AreaField form={form} name="note" label="Why are you leaving it?" hint="For example, “That page is meant to be public”. Never include a password or key." />
    </FormBox>
  );
}

function PutRight({ gone, host }: { gone: SiteProblem[]; host: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? gone : gone.slice(0, 8);
  // A change they told us was theirs was never wrong, so nobody put it right.
  const how = (p: SiteProblem) => (ASKS_WHO.includes(p.rule) && p.acceptedAt === p.fixedAt ? `${p.acceptedBy} said it was your own change` : 'Gone when we looked');
  return (
    <Sect title="Put right" note="In the last 90 days.">
      <ul className="lines">{shown.map((p) => <li key={p.id} id={p.id}><span className="grow">{wordsFor(p, host).title}</span><span className="quiet">{how(p)} on {formatDay(p.fixedAt, 'short')}</span></li>)}</ul>
      {gone.length > shown.length && <div className="row"><Button look="plain" small onClick={() => setAll(true)}>Show all {gone.length}</Button></div>}
    </Sect>
  );
}

/* ---------- The accounts it runs on ---------- */

const keyOf = (f: Found) => f.id ?? f.name;

/** The website gives away what it's built on. Each of those is an account that somebody holds the key to. */
function Behind({ found }: { found: Found[] }) {
  const { ws, can, change } = useInside();
  const navigate = useNavigate();
  const { act, busy, problem } = useAct();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const sorted = [...found].sort((a, b) => CATEGORY_IDS.indexOf(a.category) - CATEGORY_IDS.indexOf(b.category));
  const missing = sorted.filter((f) => !inRegister(f, ws.assets));
  const there = sorted.flatMap((f) => { const a = inRegister(f, ws.assets); return a ? [{ f, a }] : []; });
  const room = Math.max(PLANS[ws.business.plan].assets - ws.assets.length, 0);
  // The ones that matter most come first, so they're the ones that fit.
  const ticked = chosen ?? missing.slice(0, room).map(keyOf);
  const adding = missing.filter((f) => ticked.includes(keyOf(f)));
  const tick = (f: Found) => setChosen(ticked.includes(keyOf(f)) ? ticked.filter((x) => x !== keyOf(f)) : [...ticked, keyOf(f)]);
  const add = () => act(async () => {
    await change('POST', '/assets/bulk', { items: adding.map((f) => ({ serviceId: f.id, name: f.name, category: f.category })) });
    void navigate('/app/accounts/check');
  }, `${plural(adding.length, 'account')} added`);
  const why = (f: Found): ReactNode => `${HOW[f.how]}.`;
  return (
    <Sect title={`${plural(found.length, 'account')} behind it`} note="Worked out from what your website and your domain already show.">
      {missing.length > 0 && (
        <>
          <p>{missing.length === found.length ? (found.length === 1 ? 'It isn’t in your register yet.' : 'None of them are in your register yet.') : `${missing.length} of them ${missing.length === 1 ? 'isn’t' : 'aren’t'} in your register.`} Somebody holds the key to {missing.length === 1 ? 'it' : 'each one'}. Do you know who?</p>
          {can.manage ? (
            <>
              <fieldset className="choices"><legend className="sr">Accounts to add to your register</legend><div className="services">{missing.map((f) => <label key={keyOf(f)} className="choice"><input type="checkbox" checked={ticked.includes(keyOf(f))} onChange={() => tick(f)} /><span>{f.name}</span><span className="hint">{why(f)}</span></label>)}</div></fieldset>
              {adding.length > room && <p className="note is-warning">The free plan has room for {room ? `${room} more` : 'no more accounts'}. <Link to="/app/settings/billing">See Founder Essentials</Link>, or untick some.</p>}
              <Problem error={problem} />
              {adding.length > 0 && <div className="row"><Button small busy={busy || adding.length > room} onClick={() => void add()}>Add {plural(adding.length, 'account')} to my register</Button></div>}
              <p className="quiet">Next we’ll ask who holds each one. We never ask for a password.</p>
            </>
          ) : <Facts items={missing.map((f) => [f.name, why(f)] as const)} />}
        </>
      )}
      {there.length > 0 && (
        <>
          {missing.length > 0 && <h3>Already in your register</h3>}
          <dl className="pairs">{there.map(({ f, a }) => <div key={keyOf(f)}><dt><Link to={`/app/accounts/${a.id}`}>{a.name}</Link></dt><dd>{why(f)} Held by: {holder(a, ws)}.</dd></div>)}</dl>
        </>
      )}
    </Sect>
  );
}
