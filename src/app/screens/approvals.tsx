import { type ReactNode, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { type Approval, APPROVAL_KINDS, APPROVAL_STATUS, approvalAnswer, approvalInput, approvalTitle, REQUEST_KINDS, ROLES } from '../../shared/model.ts';
import { approversFor, waitingForYou } from '../../shared/overview.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import type { Tone } from '../../ui/tones.ts';
import { Button } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, FormBox, optionsOf, SelectField, useForm } from '../parts/form.tsx';
import { Empty, Go, Page, Sect, Typed } from '../parts/page.tsx';
import { assetOptions, DialogButton, When } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

const TONE: Record<Approval['status'], Tone> = { waiting: 'improve', approved: 'good', declined: 'attention', withdrawn: 'not_asked' };

export function Approvals() {
  const { ws, can } = useInside();
  const [shown, setShown] = useState(10);
  const yours = waitingForYou(ws);
  const others = ws.approvals.filter((a) => a.status === 'waiting' && !yours.asked.includes(a));
  const closed = ws.approvals.filter((a) => a.status !== 'waiting').sort((a, b) => b.closedAt!.localeCompare(a.closedAt!));
  const somebody = approversFor(ws).length > 0;
  return (
    <Page title="Approvals" intro={<p>Before a change that’s hard to undo, such as transferring a domain or changing where payments go, ask somebody else to agree to it. Their answer is kept here. We can’t stop a change being made on the provider’s own website, so this is a record of who agreed.</p>}
      actions={can.manage && somebody && <Go to="/app/approvals/new">Ask for approval</Go>}>
      {can.manage && <Sect title="Waiting for you" note={yours.count > 0 && 'None of these should go ahead until you’ve said yes.'}>
        {yours.count ? (
          <ul className="tasks">
            {yours.asked.map((a) => <Asked key={a.id} approval={a}><Answers approval={a} /></Asked>)}
            {yours.quotes.map((r) => <li key={r.id}><h3><Link to={`/app/help/${r.id}`}>Scope and price for: {REQUEST_KINDS[r.kind]}</Link></h3><p>Read exactly what we’ll do and what it costs, then approve it or send us a message.</p></li>)}
            {yours.fixes.map((f) => <li key={f.id}><h3><Link to={`/app/help/findings/${f.id}`}>A fix for: {f.title}</Link></h3><p>Read the correction we’ve proposed, then approve it or accept the risk.</p></li>)}
          </ul>
        ) : <p className="quiet">Nothing at the moment.</p>}
      </Sect>}
      {others.length > 0 && <Sect title="Waiting for somebody else"><ul className="tasks">{others.map((a) => <Asked key={a.id} approval={a}><Withdraw approval={a} /></Asked>)}</ul></Sect>}
      {can.manage && !somebody && (
        <Sect title="Getting a second opinion">
          <Empty title="There’s nobody else to ask yet" action={can.own && <Go look="plain" to="/app/settings/team">Invite somebody</Go>}>Invite a co-founder, or somebody else you trust, as an administrator. Then either of you can ask the other before a big change.</Empty>
        </Sect>
      )}
      {(closed.length > 0 || somebody) && (
        <Sect title="Answered" note="Kept as it was asked. Work you’ve agreed with us is on each request.">
          {closed.length ? <ul className="tasks">{closed.slice(0, shown).map((a) => <Asked key={a.id} approval={a} />)}</ul> : <p className="quiet">None yet.</p>}
          {closed.length > shown && <div className="row"><Button look="plain" onClick={() => setShown(shown + 10)}>Show more</Button></div>}
        </Sect>
      )}
    </Page>
  );
}

/** People can call themselves anything, so their email address goes with the name while they're in the team. */
function useWho() {
  const { ws } = useInside();
  return (id: string, name: string) => {
    const email = ws.members.find((m) => m.userId === id)?.email;
    return id === ws.me.userId ? 'you' : email && email !== name ? `${name} (${email})` : name;
  };
}

/** What was asked, word for word, and what came of it. */
function Asked({ approval: a, children }: { approval: Approval; children?: ReactNode }) {
  const { ws } = useInside();
  const who = useWho();
  return (
    <li>
      <h3>{APPROVAL_KINDS[a.kind]}</h3>
      {a.assetName && <p className="quiet">About {a.assetId ? <Link to={`/app/accounts/${a.assetId}`}>{a.assetName}</Link> : `${a.assetName}, since removed from the register`}</p>}
      <Typed text={a.details} />
      {a.closedAt && <p><StatusLabel tone={TONE[a.status]}>{APPROVAL_STATUS[a.status]}</StatusLabel> <span className="quiet">{a.status !== 'withdrawn' && `by ${who(a.approverId, a.approver)}, `}<When at={a.closedAt} /></span></p>}
      {a.note && <p className="note">“{a.note}”</p>}
      <p className="quiet">Asked by {who(a.askedById, a.askedBy)}{!a.closedAt && a.approverId !== ws.me.userId && `, of ${who(a.approverId, a.approver)}`}, <When at={a.createdAt} /></p>
      {children}
    </li>
  );
}

function Answers({ approval: a }: { approval: Approval }) {
  const about = <span className="sr">: {approvalTitle(a)}</span>;
  return (
    <div className="row">
      <DialogButton look="main" label={<>Approve{about}</>} title="Approve this?">{(close) => <Answer approval={a} answer="approved" close={close} />}</DialogButton>
      <DialogButton label={<>Turn down{about}</>} title="Turn this down?">{(close) => <Answer approval={a} answer="declined" close={close} />}</DialogButton>
    </div>
  );
}

function Answer({ approval: a, answer, close }: { approval: Approval; answer: 'approved' | 'declined'; close: () => void }) {
  const { change } = useInside();
  const who = useWho();
  const yes = answer === 'approved';
  const form = useForm(approvalAnswer, { answer, note: '' }, async (v) => { await change('POST', `/approvals/${a.id}/answer`, v); close(); }, yes ? 'Approved' : 'Turned down');
  return (
    <FormBox form={form} button={yes ? 'Approve' : 'Turn down'} cancel={close}>
      <p><strong>{approvalTitle(a)}</strong>, asked by {who(a.askedById, a.askedBy)}.</p>
      <p>{yes ? 'You’re saying you’ve read this and agree to it. Your name, the time and anything you add below go on record, and can’t be changed afterwards.' : 'We’ll tell them it’s a no, and why. It goes on record with your name and the time, and can’t be changed afterwards.'}</p>
      <AreaField form={form} name="note" label={yes ? 'Anything to add?' : 'Why not?'} hint={yes ? 'Optional. For example, “Fine, but wait until after the weekend”.' : 'So they know what to change before they ask again.'} />
    </FormBox>
  );
}

function Withdraw({ approval: a }: { approval: Approval }) {
  const { ws, can, change } = useInside();
  const stuck = !approversFor(ws).some((m) => m.userId === a.approverId);
  const mayWithdraw = can.own || (can.manage && a.askedById === ws.me.userId);
  return (
    <>
      {stuck && <p className="note">{a.approver} can’t approve things here any more.{mayWithdraw && ' Withdraw this, then ask somebody else.'}</p>}
      {mayWithdraw && (
        <div className="row"><AskFirst label={<>Withdraw<span className="sr">: {approvalTitle(a)}</span></>} title="Withdraw this request?" confirm="Withdraw request" done="Request withdrawn" work={() => change('POST', `/approvals/${a.id}/withdraw`)}><p>They won’t be able to answer it any more. It stays here, marked as withdrawn.</p></AskFirst></div>
      )}
    </>
  );
}

/* ---------- Asking ---------- */

export function AskForApproval() {
  const { ws, can, change } = useInside();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const people = approversFor(ws);
  // Nothing is chosen for them at first, so nobody sends the wrong kind of change by accident.
  const form = useForm(approvalInput, { kind: null as never, assetId: ws.assets.find((a) => a.id === params.get('for'))?.id ?? null, details: '', approverId: people.length === 1 ? people[0]!.userId : '' }, async (v) => {
    await change('POST', '/approvals', v);
    void navigate('/app/approvals');
  }, 'Asked for approval');
  if (!can.manage || !people.length) return <Navigate to="/app/approvals" replace />;
  return (
    <Page title="Ask for approval" back={{ to: '/app/approvals', label: 'Approvals' }} intro={<p>Say what you’re about to do, and who should agree to it first. Nobody can change this once it’s sent, so what they approve is exactly what you wrote.</p>}>
      <FormBox form={form} button="Ask for approval" cancel={() => void navigate('/app/approvals')}>
        <SelectField form={form} name="kind" label="What kind of change is it?" empty="Choose one" options={optionsOf(APPROVAL_KINDS)} />
        {ws.assets.length > 0 && <SelectField form={form} name="assetId" label="Which account is it about?" empty="None in particular" options={assetOptions(ws)} />}
        <AreaField form={form} name="details" rows={5} label="What will change, and why?" hint="Say when you’ll do it, and how you’d put it back if something goes wrong. Never include a password or a key." />
        <SelectField form={form} name="approverId" label="Who should approve it?" empty="Choose somebody" options={people.map((m) => [m.userId, `${m.name || m.email} (${ROLES[m.role].label.toLowerCase()})`] as const)} hint="They’ll get an email saying something needs their approval, without saying what it is." />
      </FormBox>
    </Page>
  );
}
