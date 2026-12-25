import { useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { formatDay } from '../../shared/dates.ts';
import { FINDING_MOVES, findingInput, type FindingMove, SEVERITIES } from '../../shared/model.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { SEVERITY_TONE } from '../../ui/tones.ts';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, CheckField, ChoiceField, FormBox, TextField, useForm } from '../parts/form.tsx';
import { Facts, Go, Page, Sect, Typed } from '../parts/page.tsx';
import { DialogButton } from '../parts/records.tsx';
import { Gone, Load, useDesk } from './frame.tsx';
import { type Detail, type StaffFinding } from './work.tsx';
import { FINDING_STEP } from './words.ts';

/* ---------- Writing one ---------- */

const MEANS = {
  critical: 'Anybody could take data, money or control today.',
  high: 'An ordinary user could reach data or actions that aren’t theirs.',
  medium: 'It takes unusual conditions, or the harm would be limited.',
  low: 'Worth fixing, but it does little harm by itself.',
} as const;
const draftInput = findingInput.omit({ projectId: true });

export function WriteFinding() {
  const { id = '', finding } = useParams();
  return <Load<Detail> path={`/requests/${id}`}>{(d) => { const f = d.findings.find((x) => x.id === finding); return finding && !f ? <Gone /> : <Writer d={d} f={f} />; }}</Load>;
}

function Writer({ d, f }: { d: Detail; f?: StaffFinding }) {
  const { change, me } = useDesk();
  const navigate = useNavigate();
  const list = `/app/staff/requests/${d.request.id}`;
  const back = f ? `${list}/findings/${f.id}` : list;
  const form = useForm(draftInput, f ?? { title: '', service: '', severity: 'medium', description: '', evidence: '', impact: '', recommendation: '', effort: '', verification: '', limitations: '' }, async (v) => {
    const saved = f ? await change<{ id: string }>('PUT', `/findings/${f.id}`, v) : await change<{ id: string }>('POST', `/requests/${d.request.id}/findings`, v);
    void navigate(`${list}/findings/${saved.id}`, { replace: true });
  }, 'Draft saved');
  return (
    <Page title={f ? 'Change this finding' : 'Write a finding'} back={{ to: back, label: f ? 'The finding' : 'The request' }} intro={<p>For {d.business.name}. It stays a draft until somebody else has checked it. Write it for a founder, not for a security engineer.</p>}>
      <FormBox form={form} button="Save as a draft" cancel={() => void navigate(back)}>
        {f && f.writtenBy !== me.user.id && <p className="note">Once you change this, you’re its author, so somebody else will have to check it.</p>}
        <TextField form={form} name="title" label="What’s wrong, in one line" hint="Say what can happen, such as “A customer can open another customer’s booking”." />
        <TextField form={form} name="service" label="What it affects" hint="The page, service or part of the code." />
        <ChoiceField form={form} name="severity" label="How serious is it?" options={(Object.keys(SEVERITIES) as (keyof typeof SEVERITIES)[]).map((k) => [k, SEVERITIES[k], MEANS[k]] as const)} />
        <AreaField form={form} name="description" rows={5} label="What’s wrong" hint="Plain words first. Technical detail can follow." />
        <AreaField form={form} name="evidence" rows={6} label="How we know" hint="What you did and what you saw, so that somebody else could repeat it. Never paste a real key, a password or a customer’s details." />
        <AreaField form={form} name="impact" rows={4} label="What it could mean" hint="For the business, and for its customers." />
        <AreaField form={form} name="recommendation" rows={5} label="What to do about it" />
        <TextField form={form} name="effort" label="How much work it is" hint="For example, “About half a day for someone who knows the code”." />
        <AreaField form={form} name="limitations" rows={3} label="What this doesn’t cover" hint="What you didn’t test, and what you couldn’t be sure of." />
        <AreaField form={form} name="verification" rows={3} label="What has been checked so far (optional)" />
      </FormBox>
    </Page>
  );
}

/* ---------- Reading and checking one ---------- */

export function StaffFindingPage() {
  const { id = '', finding } = useParams();
  return <Load<Detail> path={`/requests/${id}`}>{(d) => { const f = d.findings.find((x) => x.id === finding); return f ? <Reader d={d} f={f} /> : <Gone />; }}</Load>;
}

function Reader({ d, f }: { d: Detail; f: StaffFinding }) {
  return (
    <Page title={f.title} own back={{ to: `/app/staff/requests/${d.request.id}`, label: 'The request' }} status={<StatusLabel tone={SEVERITY_TONE[f.severity]}>{SEVERITIES[f.severity]}</StatusLabel>} intro={<Typed text={f.impact} />}>
      <Sect title={f.publishedAt ? 'Where it’s up to' : 'Draft'}>{f.publishedAt ? <Published f={f} /> : <Draft d={d} f={f} />}</Sect>
      <Sect title="What’s wrong"><Typed text={f.description} /><Facts items={[['It affects', f.service]]} /></Sect>
      <Sect title="How we know"><Typed text={f.evidence} /></Sect>
      <Sect title="What to do about it"><Typed text={f.recommendation} /><Facts items={[['How much work', f.effort]]} /></Sect>
      <Sect title="What has been checked">{f.verification ? <Typed text={f.verification} /> : <p className="quiet">Nothing recorded yet.</p>}</Sect>
      <Sect title="What this doesn’t cover"><Typed text={f.limitations} /></Sect>
    </Page>
  );
}

function Draft({ d, f }: { d: Detail; f: StaffFinding }) {
  const { can, change, me } = useDesk();
  const navigate = useNavigate();
  const list = `/app/staff/requests/${d.request.id}`;
  const mine = f.writtenBy === me.user.id;
  return (
    <>
      <p>{mine ? 'You wrote this, so somebody else has to check it before the customer can see it.' : <><strong>{f.author || 'A colleague'}</strong> wrote this. The customer can’t see it until you’ve checked it and published it.</>}</p>
      {can.review && (
        <div className="row">
          {!mine && <DialogButton look="main" small label="Publish to the customer" title="Publish this finding?">{(close) => <PublishForm f={f} close={close} />}</DialogButton>}
          <Go small look="plain" to={`${list}/findings/${f.id}/edit`}>Change it</Go>
          <AskFirst label="Delete the draft" title="Delete this draft?" confirm="Delete it" done="Draft deleted" work={async () => { await change('DELETE', `/findings/${f.id}`); void navigate(list, { replace: true }); }}><p>It can’t be brought back. If the problem is real, publish it instead.</p></AskFirst>
        </div>
      )}
    </>
  );
}

const sureInput = z.object({ sure: z.boolean().refine((v) => v, 'Tick this once you’ve read it all. If you aren’t sure, talk to the author first.') });
function PublishForm({ f, close }: { f: StaffFinding; close: () => void }) {
  const { change } = useDesk();
  const form = useForm(sureInput, { sure: false }, async () => { await change('POST', `/findings/${f.id}/publish`, { updatedAt: f.updatedAt }); close(); }, 'Published');
  return (
    <FormBox form={form} button="Publish it" working="Publishing" cancel={close}>
      <p>The customer will be told straight away that there’s something to read. Before that, check that:</p>
      <ul className="plain-list"><li>the evidence proves it, and you could repeat it</li><li>it’s as serious as it says, and no more</li><li>there’s no real key, password or customer’s detail anywhere in it</li><li>a founder would understand what to do next</li></ul>
      <CheckField form={form} name="sure" label="I’ve read all of it and checked those four things." />
    </FormBox>
  );
}

function Published({ f }: { f: StaffFinding }) {
  const { can, change } = useDesk();
  const moves = FINDING_MOVES[f.status].filter((m) => m.by === 'us');
  return (
    <>
      <p><strong>{FINDING_STEP[f.status]}.</strong> {moves.length ? 'This is waiting for us.' : f.status === 'verified' ? 'It’s fixed, and we’ve checked it live.' : f.status === 'accepted' ? 'Nobody is working on it. The customer’s reason is recorded below.' : 'This is waiting for the customer.'} The customer has been able to see it since {formatDay(f.publishedAt)}.</p>
      {can.review && (
        <div className="row">
          {moves.map((m, i) => <DialogButton key={m.to} small look={i ? 'plain' : 'main'} label={m.label} title={`${m.label}?`}>{(close) => <MoveForm f={f} move={m} close={close} />}</DialogButton>)}
          <AskFirst label="Withdraw it" title="Withdraw this finding?" confirm="Withdraw it" done="Withdrawn" work={() => change('POST', `/findings/${f.id}/withdraw`)}><p>The customer won’t be able to see it until it’s been checked and published again, and the task it added to their plan goes too. They’ll be told that we’re checking it.</p></AskFirst>
        </div>
      )}
    </>
  );
}

function MoveForm({ f, move, close }: { f: StaffFinding; move: FindingMove; close: () => void }) {
  const { change } = useDesk();
  const note = z.string().trim().max(2000);
  const form = useForm(z.object({ note: move.needs ? note.min(10, 'Say what you tested and what you saw.') : note }), { note: '' }, async (v) => { await change('POST', `/findings/${f.id}/move`, { to: move.to, note: v.note }); close(); }, 'Moved on');
  return (
    <FormBox form={form} button={move.label} cancel={close}>
      {move.to === 'proposed' && <p>This asks the customer to approve what’s under “What to do about it”. Nobody changes anything until they have.</p>}
      <AreaField form={form} name="note" rows={4} label={move.needs ? 'What did you test, and what did you see?' : 'Anything to add? (optional)'} hint={move.needs ? 'Kept with the finding, with your name and today’s date. A build that works isn’t proof that the problem has gone.' : undefined} />
    </FormBox>
  );
}
