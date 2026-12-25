import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { formatDay, plural, pounds } from '../../shared/dates.ts';
import { type Finding, FINDING_MOVES, type Message, messageInput, PROJECT_KINDS, REQUEST_KINDS, requestMoves, requestUpdate, SCOPE_COVERS, SCOPES, type ServiceRequest, SEVERITIES, type StaffRole } from '../../shared/model.ts';
import { OFFERS, type PlanId } from '../../shared/plans.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { SEVERITY_TONE } from '../../ui/tones.ts';
import { ActButton, Button } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, type Form, FormBox, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Empty, Facts, Go, Page, Sect, Typed } from '../parts/page.tsx';
import { When } from '../parts/records.tsx';
import { Talk } from '../parts/talk.tsx';
import { Load, useDesk } from './frame.tsx';
import { FINDING_STEP, type Job, nextStep, REQUEST_STEP } from './words.ts';

/* ---------- The queue ---------- */

export function Work() {
  const { me } = useDesk();
  const [mine, setMine] = useState(false);
  return (
    <Page title="Work" intro={<p>Everything customers have asked us for, with whatever is waiting for us at the top.</p>}>
      <Load<{ requests: Job[] }> path="/requests">{({ requests }) => {
        const shown = requests.filter((j) => !mine || j.assignedTo === me.user.id);
        const having = (turn: string) => shown.filter((j) => nextStep(j).turn === turn);
        const [ours, theirs, closed] = [having('us'), having('them'), having('nobody')];
        return (
          <>
            {requests.length > 0 && <label className="choice"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /><span>Only show what’s been given to me</span></label>}
            {!shown.length && <Empty title={mine ? 'Nothing has been given to you' : 'No requests yet'}>{mine ? 'Open a request and choose yourself as the person looking after it.' : 'When a customer asks for help, it appears here.'}</Empty>}
            {ours.length > 0 && <Sect wide title="Waiting for us"><Queue jobs={[...ours].reverse()} /></Sect>}
            {theirs.length > 0 && <Sect wide title="Waiting for the customer"><Queue jobs={theirs} /></Sect>}
            {closed.length > 0 && <Sect wide title="Closed"><Queue jobs={closed} /></Sect>}
          </>
        );
      }}</Load>
    </Page>
  );
}

const Queue = ({ jobs }: { jobs: Job[] }) => (
  <table className="cells">
    <thead><tr><th scope="col">Customer</th><th scope="col">Next</th><th scope="col">Looked after by</th><th scope="col">Asked</th></tr></thead>
    <tbody>{jobs.map((j) => (
      <tr key={j.id}>
        <th scope="row"><Link to={`/app/staff/requests/${j.id}`}>{j.business}</Link><span className="under">{REQUEST_KINDS[j.kind]}</span></th>
        <td data-label="Next"><span>{nextStep(j).words}<span className="under">{REQUEST_STEP[j.status]}</span></span></td>
        <td data-label="Looked after by">{j.assignee || <span className="quiet">Nobody yet</span>}</td>
        <td data-label="Asked"><span>{formatDay(j.createdAt, 'short')}{j.timing && <span className="under">{j.timing}</span>}</span></td>
      </tr>
    ))}</tbody>
  </table>
);

/* ---------- One request ---------- */

export type StaffFinding = Finding & { writtenBy: string; author: string | null };
export type Detail = {
  request: Omit<ServiceRequest, 'messages'> & { businessId: string; assignedTo: string | null };
  business: { id: string; name: string; plan: PlanId };
  project: { id: string; name: string; kind: keyof typeof PROJECT_KINDS; url: string; description: string } | null;
  messages: Message[];
  /** Empty for support staff, who can only see how far the findings have got. */
  findings: StaffFinding[];
  progress: Pick<Finding, 'status' | 'publishedAt'>[];
  staff: { id: string; name: string; role: StaffRole }[];
  reviewers: string[];
  grantUntil: string | null;
  invoiced: boolean;
};

export function OneJob() {
  const { id = '' } = useParams();
  return <Load<Detail> key={id} path={`/requests/${id}`}>{(d) => <JobPage d={d} />}</Load>;
}

const drafts = (d: Detail) => d.progress.filter((f) => !f.publishedAt).length;
const ourTurn = (f: Detail['progress'][number]) => f.publishedAt !== null && FINDING_MOVES[f.status].some((m) => m.by === 'us');
const price = (pence: number | null) => (pence === null ? 'Not set yet' : pence === 0 ? 'No charge' : pounds(pence));

function JobPage({ d }: { d: Detail }) {
  const { can, change, me } = useDesk();
  const { request: r, business } = d;
  const next = nextStep({ ...r, invoiced: d.invoiced, toCheck: drafts(d), toMove: d.progress.filter(ourTurn).length, waiting: d.messages.at(-1)?.staff === false });
  const settled = !['requested', 'scoping'].includes(r.status);
  const looking = d.staff.find((s) => s.id === r.assignedTo)?.name;
  return (
    <Page title={REQUEST_KINDS[r.kind]} back={{ to: '/app/staff/requests', label: 'Work' }}
      status={<StatusLabel tone={next.turn === 'us' ? 'improve' : next.turn === 'them' ? 'unverified' : 'not_asked'}>{REQUEST_STEP[r.status]}</StatusLabel>}
      intro={<p>For {can.support ? <Link to={`/app/staff/customers/${business.id}`}>{business.name}</Link> : <strong>{business.name}</strong>}.{next.turn !== 'nobody' && ` Next: ${next.words.charAt(0).toLowerCase()}${next.words.slice(1)}.`}</p>}
      actions={can.review && requestMoves(r).length > 0 && <Moves d={d} ours={next.turn === 'us'} />}>
      <Sect title="What they asked for">
        <Facts items={[
          ['Details', <Typed key="d" text={r.details} />],
          r.scopes.length > 0 && ['To look at', r.scopes.map((s) => SCOPES[s]).join(', ')],
          d.project !== null && ['Project', <span key="p">{d.project.name}<span className="under">{[PROJECT_KINDS[d.project.kind], d.project.url, d.project.description].filter(Boolean).join('. ')}</span></span>],
          r.timing !== '' && ['When', r.timing],
          ['Their plan', business.plan === 'free' ? 'Free' : OFFERS[business.plan].name],
          ['Asked on', formatDay(r.createdAt)],
        ]} />
      </Sect>
      <Sect title="Scope and price" note={settled ? 'This is what the customer was sent. We can’t go beyond it.' : 'Say exactly what will and won’t be looked at. It’s what the customer approves, and the limit of what we may touch.'}>
        {settled ? (
          <>
            <Typed text={r.scopeText} />
            <Facts items={[['Price', price(r.quotePence)], ['Who will do it', r.reviewer], r.authorisedAt !== null && ['Approved', <When key="a" at={r.authorisedAt} />], r.quotePence ? ['Payment', r.paidAt ? <When key="p" at={r.paidAt} /> : d.invoiced ? 'They asked for an invoice, which isn’t paid yet' : 'Not yet'] : null]} />
          </>
        ) : can.review ? <ScopeForm d={d} /> : <p className="quiet">A reviewer writes this.</p>}
        {(settled || !can.review) && (
          <div className="row"><span>Looked after by {looking ? <strong>{looking}</strong> : 'nobody yet'}.</span>
            {can.review && r.assignedTo !== me.user.id && r.status !== 'closed' && <ActButton look="link" done="It’s yours" work={() => change('PUT', `/requests/${r.id}`, { scopeText: r.scopeText, quotePence: r.quotePence, reviewer: r.reviewer, assignedTo: me.user.id })}>Take it on</ActButton>}
          </div>
        )}
      </Sect>
      {(d.progress.length > 0 || r.kind === 'review') && settled && r.status !== 'quoted' && <Sect wide title="Findings" action={can.review && ['active', 'delivered'].includes(r.status) && <Go small look="plain" to={`/app/staff/requests/${r.id}/findings/new`}>Write a finding</Go>}><FindingList d={d} /></Sect>}
      <Messages d={d} />
      <Sect title="Their records">
        {d.grantUntil ? (
          <><p>{business.name} has let us look at their records until <When at={d.grantUntil} />. Each time somebody opens them, it’s written down where the customer can see it.</p><div className="row"><Go small look="plain" to={`/app/staff/customers/${business.id}/records`}>Open their records</Go></div></>
        ) : <p>We can’t see what they’ve recorded about their accounts and people. If you need to, ask an owner to allow it in their settings, under Privacy and data.</p>}
      </Sect>
    </Page>
  );
}

type Step = { label: string; title: string; about: string; confirm: string; done: string; ending?: boolean };
/** What each move means for the customer, said before it's made. */
function stepWords(d: Detail, to: ServiceRequest['status']): Step {
  const { status, quotePence } = d.request;
  const left = drafts(d);
  if (to === 'scoping' && status === 'quoted') return { label: 'Take the quote back', title: 'Take the quote back?', about: 'They won’t be able to approve it until you send it again. Tell them why in a message.', confirm: 'Take it back', done: 'Quote taken back' };
  if (to === 'scoping') return { label: 'Start agreeing the scope', title: 'Start agreeing the scope?', about: 'They’ll be told that we’re working on a scope and a price.', confirm: 'Start', done: 'Moved on' };
  if (to === 'quoted') return { label: 'Send the quote', title: 'Send this quote?', about: `They’ll be able to approve the scope as you last saved it, for ${price(quotePence).toLowerCase()}. Once it’s sent you can’t change it without taking it back.`, confirm: 'Send it', done: 'Quote sent' };
  if (to === 'active' && status === 'delivered') return { label: 'Reopen the work', title: 'Reopen the work?', about: 'They’ll see that it’s in progress again.', confirm: 'Reopen it', done: 'Reopened' };
  if (to === 'active') return { label: 'Start the work', title: 'Start the work?', about: 'Only look at what’s in the scope. If you find you need to go further, stop, and agree a new scope first.', confirm: 'Start', done: 'Started' };
  if (to === 'delivered') return { label: 'Mark as delivered', title: 'Is everything finished?', about: left ? `${left === 1 ? 'One finding is still a draft' : `${left} findings are still drafts`}, and the customer can’t see drafts. Have somebody check and publish them first, or delete them.` : 'They’ll be told that the work is finished and ready to read.', confirm: 'Mark as delivered', done: 'Delivered' };
  if (status === 'delivered') return { label: 'Close it', title: 'Close this request?', about: 'It stays there for them to read, but nobody can add to it.', confirm: 'Close it', done: 'Closed', ending: true };
  return { label: status === 'active' ? 'Stop and close it' : 'Close without doing it', title: 'Close this request?', about: `They won’t be able to reply here any more. Send a message first to say why.${d.invoiced ? ' The invoice they asked for will be cancelled too.' : ''}`, confirm: 'Close it', done: 'Closed', ending: true };
}
function Moves({ d, ours }: { d: Detail; ours: boolean }) {
  const { change } = useDesk();
  return <>{requestMoves(d.request).map((to, i) => {
    const w = stepWords(d, to);
    return <AskFirst key={to} look={i ? 'link' : ours ? 'main' : 'plain'} safe={!w.ending} label={w.label} title={w.title} confirm={w.confirm} done={w.done} work={() => change('POST', `/requests/${d.request.id}/move`, { to })}><p>{w.about}</p></AskFirst>;
  })}</>;
}

/* ---------- Scope, price and who ---------- */

/** Somewhere to start, so that no scope goes out without its limits. */
const outline = (r: Detail['request']) => (r.kind === 'review' ? [
  'What we’ll look at', ...r.scopes.map((s) => `- ${SCOPES[s]}: ${SCOPE_COVERS[s].charAt(0).toLowerCase()}${SCOPE_COVERS[s].slice(1)}`), '- [anything else you’ve agreed]', '',
  'Where', '- [each web address and code repository, and whether it’s a test copy or the live application]', '',
  'What we won’t do', '- Change anything in your live application', '- Ask for anybody’s password, or use one', '- Look at anything that isn’t listed here', '',
  'What you’ll get', '- Every finding in writing, with the evidence, how serious it is and what to do about it', '- A second person’s check before you see it', '- A re-test of each fix you make within [how long]', '',
  'What it can’t tell you', '- It covers what’s listed here, on the days we look. It doesn’t mean nothing else is wrong.',
] : [
  'What we’ll do', '- [each thing, in order]', '', 'What we need from you', '- [who should be there, and for how long]', '',
  'What we won’t do', '- Ask for a password, key or code, or look while you type one', '- Change or delete anything without you saying so at the time', '', 'What you’ll have at the end', '- [what will be different]',
]).join('\n');

const scopeInput = requestUpdate.omit({ quotePence: true }).extend({
  price: z.string().trim().regex(/^(\d{1,5}(\.\d\d)?)?$/, 'Enter pounds, like 649 or 649.50.'),
  reviewer: z.string().max(120).nullable().transform((x) => x ?? ''),
});
function ScopeForm({ d }: { d: Detail }) {
  const { change } = useDesk();
  const { request: r } = d;
  const review = r.kind === 'review';
  const form = useForm(scopeInput, { scopeText: r.scopeText, price: r.quotePence === null ? '' : String(r.quotePence / 100).replace(/(\.\d)$/, '$10'), reviewer: r.reviewer || null, assignedTo: r.assignedTo },
    ({ price: typed, ...v }) => change('PUT', `/requests/${r.id}`, { ...v, quotePence: typed === '' ? null : Math.round(Number(typed) * 100) }), 'Saved');
  const names = [...new Set([...d.reviewers, ...(review ? [] : d.staff.map((s) => s.name).filter(Boolean)), ...(r.reviewer ? [r.reviewer] : [])])];
  return (
    <FormBox form={form} button="Save">
      <AreaField form={form} name="scopeText" rows={form.values.scopeText ? 16 : 5} label="The scope" hint="The customer reads this and approves it word for word." />
      {!form.values.scopeText && <div className="row"><Button small look="plain" onClick={() => form.set('scopeText', outline(r))}>Start from our outline</Button></div>}
      <div className="pair">
        <TextField form={form} name="price" label="Price in pounds" inputMode="decimal" short hint="Put 0 if there’s nothing to pay." />
        <SelectField form={form} name="assignedTo" label="Looked after by" empty="Nobody yet" options={d.staff.map((s) => [s.id, s.name] as const)} hint="Who answers the customer." />
      </div>
      {names.length > 0 && <SelectField form={form} name="reviewer" label="Who will do the work" empty="Choose someone" options={names.map((n) => [n, n] as const)} hint={review ? 'Only people on our public team page can carry out a review.' : 'The customer sees this name.'} />}
      {review && !d.reviewers.length && <p className="note is-warning"><strong>A review can’t be quoted yet.</strong> The person doing it has to be named on our public team page, with what qualifies them, and nobody is listed there.</p>}
    </FormBox>
  );
}

/* ---------- Findings and messages ---------- */

function FindingList({ d }: { d: Detail }) {
  const { can, me } = useDesk();
  if (!d.progress.length) return <p className="quiet">None written yet.</p>;
  if (!can.review) {
    const left = drafts(d);
    return <p>{plural(d.progress.length, 'finding')} so far{left > 0 && `, including ${plural(left, 'draft')} the customer can’t see yet`}. What’s in them is only for reviewers and administrators.</p>;
  }
  return (
    <table className="cells">
      <thead><tr><th scope="col">Finding</th><th scope="col">How serious</th><th scope="col">Where it’s up to</th></tr></thead>
      <tbody>{d.findings.map((f) => (
        <tr key={f.id}>
          <th scope="row"><Link to={`/app/staff/requests/${d.request.id}/findings/${f.id}`}>{f.title}</Link><span className="under">{f.service}</span></th>
          <td data-label="How serious"><StatusLabel tone={SEVERITY_TONE[f.severity]}>{SEVERITIES[f.severity]}</StatusLabel></td>
          <td data-label="Where it’s up to">{f.publishedAt
            ? <span>{FINDING_STEP[f.status]}{ourTurn(f) && <span className="under">Waiting for us</span>}</span>
            : <span>Draft by {f.author || 'a colleague'}<span className="under">{f.writtenBy === me.user.id ? 'Somebody else has to check it' : 'Ready for you to check'}</span></span>}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function Messages({ d }: { d: Detail }) {
  const { change } = useDesk();
  const { id, status } = d.request;
  const form: Form<z.input<typeof messageInput>> = useForm(messageInput, { body: '' }, async (v) => { await change('POST', `/requests/${id}/messages`, v); form.set('body', ''); }, 'Message sent');
  return (
    <Sect title="Messages" note={d.messages.length > 0 && plural(d.messages.length, 'message')}>
      <Talk messages={d.messages} />
      {status === 'closed' ? !d.messages.length && <p className="quiet">There weren’t any.</p> : (
        <FormBox form={form} button="Send" working="Sending"><AreaField form={form} name="body" label={d.messages.length ? 'Reply' : 'Send them a message'} hint="Never ask for a password, key or code. If they send one, tell them to change it." /></FormBox>
      )}
    </Sect>
  );
}
