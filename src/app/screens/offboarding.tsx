import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { serviceById } from '../../shared/catalogue/services.ts';
import { addDays, formatDay, plural } from '../../shared/dates.ts';
import { type Offboarding, type OffboardingStep, type Person, STEP_STATUS } from '../../shared/model.ts';
import { planOffboarding } from '../../shared/offboarding.ts';
import { PLANS } from '../../shared/plans.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { ActButton } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, DateField, FormBox, useForm } from '../parts/form.tsx';
import { Away, Go, NotThere, Page, Sect, Typed } from '../parts/page.tsx';
import { DialogButton, nameOf } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

/** Everything that has to happen when somebody leaves, one step at a time. */
export function Leaving() {
  const { ws } = useInside();
  const { id } = useParams();
  const person = ws.people.find((p) => p.id === id);
  if (!person) return <NotThere what="That person" back="/app/people" />;
  const checklist = ws.offboardings.find((o) => o.personId === person.id && o.status === 'open') ?? ws.offboardings.find((o) => o.personId === person.id);
  return checklist ? <Checklist person={person} checklist={checklist} /> : <StartLeaving person={person} />;
}

const startInput = z.object({ endsOn: z.string({ error: 'Enter their last day.' }).min(1, 'Enter their last day.') });
function StartLeaving({ person }: { person: Person }) {
  const { ws, today, can, change } = useInside();
  const first = person.name.split(' ')[0]!;
  const steps = planOffboarding(person, ws);
  const included = PLANS[ws.business.plan].offboarding;
  const form = useForm(startInput, { endsOn: person.endsOn ?? '' }, (v) => change('POST', `/people/${person.id}/offboarding`, v), 'Checklist ready');
  return (
    <Page title={`${person.name} is leaving`} own back={{ to: `/app/people/${person.id}`, label: person.name }}
      intro={<p>We’ll make a checklist from what’s recorded: every service {first} can reach, anything in their name, and the passwords they may know.</p>}>
      {!included ? <div className="note stack"><p>Leaving checklists are part of Founder Essentials.</p><Go small to="/app/settings/billing">See what each plan includes</Go></div>
        : can.manage ? (
          <Sect title="When do they finish?">
            <FormBox form={form} button="Make the checklist"><DateField form={form} name="endsOn" label={`${first}’s last day`} hint={`Today is ${formatDay(today)}. If they’ve already gone, enter the day they stopped.`} min={addDays(today, -3650)} /></FormBox>
          </Sect>
        ) : <p className="quiet">An owner or administrator can start this.</p>}
      <Sect title={`${plural(steps.length, 'step')} so far`} note="Is something missing? Record it on their page first, and it will be added.">
        <ul className="lines">{steps.map((s) => <li key={s.key}>{s.title}</li>)}</ul>
      </Sect>
    </Page>
  );
}

function Checklist({ person, checklist: o }: { person: Person; checklist: Offboarding }) {
  const { ws, can, change } = useInside();
  const navigate = useNavigate();
  const of = (status: OffboardingStep['status']) => o.steps.filter((s) => s.status === status);
  const [todo, awaiting, confirmed, skipped] = [of('todo'), of('awaiting'), of('confirmed'), of('not_needed')];
  const first = person.name.split(' ')[0]!;
  const open = o.status === 'open';
  const left = todo.length + awaiting.length;
  const member = ws.members.find((m) => m.personId === person.id);
  const row = (s: OffboardingStep) => <StepRow key={s.id} step={s} checklist={o} person={person} />;
  return (
    <Page title={`${person.name} is leaving`} own back={{ to: `/app/people/${person.id}`, label: person.name }}
      status={<StatusLabel tone={open ? 'improve' : 'good'}>{open ? `${confirmed.length + skipped.length} of ${o.steps.length} finished` : 'Finished'}</StatusLabel>}
      intro={<p>{open ? `Last day: ${formatDay(o.endsOn)}. A step only counts once you’ve checked it for yourself.` : `${first} left on ${formatDay(o.endsOn)}. This checklist was finished on ${formatDay(o.completedAt)} and is kept as a record.`}</p>}
      actions={open && <Go look="plain" to="/app/reports/handover">Handover checklist for {first}</Go>}>
      {open && member && <p className="note is-warning">{first} can still sign in to this workspace. <Link to="/app/settings/team">Remove them in Settings</Link></p>}
      {awaiting.length > 0 && <Sect title={can.manage ? 'Waiting for you to confirm' : 'Waiting to be confirmed'} note="Asked for or done, but nobody has checked yet."><ul className="tasks">{awaiting.map(row)}</ul></Sect>}
      {todo.length > 0 && <Sect title="Still to do"><ul className="tasks">{todo.map(row)}</ul></Sect>}
      {confirmed.length > 0 && <Sect title={STEP_STATUS.confirmed} note="Checked, with who and when."><ul className="tasks">{confirmed.map(row)}</ul></Sect>}
      {skipped.length > 0 && <Sect title={STEP_STATUS.not_needed}><ul className="tasks">{skipped.map(row)}</ul></Sect>}
      {open && can.manage && (
        <Sect title="Finish">
          {left ? <p>You can finish once every step is completed or marked as not needed. {left === 1 ? 'One is' : `${left} are`} left.</p>
            : <><p>Everything is done. Finishing moves {first} to your list of people who have left, and keeps this checklist.</p><div className="row"><ActButton work={() => change('POST', `/offboardings/${o.id}/complete`)} done={`${first}’s departure is recorded`}>Finish</ActButton></div></>}
          <div className="row"><AskFirst label={`${first} is staying after all`} title={`Delete ${first}’s leaving checklist?`} confirm="Delete the checklist" done="Checklist deleted" work={async () => { await change('DELETE', `/offboardings/${o.id}`); void navigate(`/app/people/${person.id}`); }}><p>The checklist and its notes will be deleted. Access you’ve already recorded as removed stays removed, so add back anything {first} still needs.</p></AskFirst></div>
        </Sect>
      )}
    </Page>
  );
}

function StepRow({ step: s, checklist: o, person }: { step: OffboardingStep; checklist: Offboarding; person: Person }) {
  const { ws, can, change } = useInside();
  const first = person.name.split(' ')[0]!;
  const [what, id] = s.key.split(':') as [string, string | undefined];
  const asset = ws.assets.find((a) => a.id === s.assetId);
  const service = serviceById(asset?.serviceId ?? null);
  const guide = what === 'remove' ? service?.people : what === 'transfer' ? service?.transfer : undefined;
  const set = (status: OffboardingStep['status'], note = '') => change('PATCH', `/offboardings/${o.id}/steps/${s.id}`, { status, note });
  // Confirming some steps also corrects the register, so say what will change before it does.
  const also: ReactNode = what === 'remove' && asset ? `Your register will show ${first} no longer has access to ${asset.name}.`
    : what === 'transfer' && asset ? `Your register will show ${asset.name} is held by the business.`
    : what === 'replace' ? `${nameOf(id ?? null, ws.credentials.map((c) => ({ id: c.id, name: c.label })), 'It')} will be marked as replaced, with the old one cancelled.` : null;
  const working = o.status === 'open' && can.manage;
  const over = s.status === 'confirmed' || s.status === 'not_needed';
  return (
    <li>
      <h3>{s.title}</h3>
      {over ? (
        <>
          {s.note && <Typed text={s.note} />}
          <p className="quiet"><StatusLabel tone={s.status === 'confirmed' ? 'good' : 'not_asked'}>{STEP_STATUS[s.status]}</StatusLabel> {[s.doneBy, s.doneAt && formatDay(s.doneAt, 'short')].filter(Boolean).join(', ')}</p>
        </>
      ) : <p>{s.detail}</p>}
      {!over && guide && service && <p><Away href={guide.url}>{service.name}’s own instructions</Away></p>}
      {!over && what === 'replace' && id && <p><Link to={`/app/credentials/${id}`}>See how to replace it safely</Link></p>}
      {s.status === 'awaiting' && <p className="quiet"><StatusLabel tone="unverified">{STEP_STATUS.awaiting}</StatusLabel> since {formatDay(s.doneAt, 'short')}</p>}
      {working && !over && (
        <div className="row">
          <DialogButton small look={s.status === 'awaiting' ? 'main' : 'plain'} label={<>Done and checked<span className="sr">: {s.title}</span></>} title={s.title}>{(close) => <NoteForm close={close} save={(note) => set('confirmed', note)} button="Yes, it’s done" done="Step completed" label="What did you see?" hint="Optional. For example, “They’re no longer in the list of people”. Never include a password or code." intro={also} />}</DialogButton>
          {s.status === 'todo' ? <ActButton look="link" work={() => set('awaiting')} done="Moved to the ones waiting for you">Done, but not checked<span className="sr">: {s.title}</span></ActButton> : <ActButton look="link" work={() => set('todo')} done="Back on the list">Not done yet<span className="sr">: {s.title}</span></ActButton>}
          <DialogButton look="link" label={<>Not needed<span className="sr">: {s.title}</span></>} title="Why isn’t this needed?">{(close) => <NoteForm must close={close} save={(note) => set('not_needed', note)} button="Mark as not needed" done="Marked as not needed" label="Your reason" />}</DialogButton>
        </div>
      )}
      {working && over && <div className="row"><ActButton look="link" work={() => set('todo')} done="Back on the list">Undo<span className="sr">: {s.title}</span></ActButton></div>}
    </li>
  );
}

const optional = z.object({ note: z.string().trim().max(400, 'Keep this under 400 characters.') });
const needed = z.object({ note: z.string().trim().min(3, 'Say why, so you remember later.').max(400, 'Keep this under 400 characters.') });
function NoteForm({ save, close, button, done, label, hint, intro, must }: { save: (note: string) => Promise<unknown>; close: () => void; button: string; done: string; label: string; hint?: string; intro?: ReactNode; must?: boolean }) {
  const form = useForm(must ? needed : optional, { note: '' }, async (v) => { await save(v.note); close(); }, done);
  return <FormBox form={form} button={button} cancel={close}>{intro && <p>{intro}</p>}<AreaField form={form} name="note" label={label} hint={hint} /></FormBox>;
}
