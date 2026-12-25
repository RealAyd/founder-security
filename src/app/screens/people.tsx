import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { serviceById } from '../../shared/catalogue/services.ts';
import { addDays, formatDay, listOf, plural } from '../../shared/dates.ts';
import { ACCESS_LEVELS, DECISIONS, type Decision, type Person, PERSON_KINDS, personInput, ROLES } from '../../shared/model.ts';
import { PLANS } from '../../shared/plans.ts';
import { openTasks, REVIEW_EVERY_DAYS, REVIEW_STATE, reviewDue, reviewsDue, reviewState } from '../../shared/tasks.ts';
import { Icon, StatusLabel } from '../../ui/icons.tsx';
import { REVIEW_TONE } from '../../ui/tones.ts';
import { AccessButtons, AccessForm, until } from '../parts/access.tsx';
import { Button } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, ChoiceField, DateField, FormBox, optionsOf, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Away, Empty, Facts, Go, NotThere, Page, Sect, Tabs, Typed } from '../parts/page.tsx';
import { bodyOf, DialogButton, nameOf, When } from '../parts/records.tsx';
import { TaskLines } from '../parts/task.tsx';
import { useInside } from '../session.tsx';

function PeopleTabs() {
  const { ws, today } = useInside();
  return <Tabs label="People" items={[['/app/people', 'People'], ['/app/people/reviews', 'Access reviews', reviewsDue(ws, today).length]]} />;
}
const KINDS = Object.keys(PERSON_KINDS);

export function People() {
  const { ws, today, can } = useInside();
  const people = [...ws.people].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name));
  const here = people.filter((p) => p.status !== 'left');
  const gone = people.filter((p) => p.status === 'left');
  const due = reviewsDue(ws, today);
  const most = PLANS[ws.business.plan].people;
  return (
    <Page title="People and access" tabs={<PeopleTabs />}
      intro={<p>Everyone who can get into something your business depends on. {due.length ? `${listOf(due.map((p) => p.name))} ${due.length === 1 ? 'has' : 'have'} access that’s due to be checked.` : ''}</p>}
      actions={can.manage && <AddPerson />}>
      {here.length ? (
        <table className="cells">
          <thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Can reach</th><th scope="col">Access review</th></tr></thead>
          <tbody>{here.map((p) => {
            const access = ws.access.filter((a) => a.personId === p.id && a.status === 'active');
            const strong = access.filter((a) => a.level !== 'member').length;
            const state = reviewState(p, ws.access, today);
            return (
              <tr key={p.id}>
                <th scope="row"><Link to={`/app/people/${p.id}`}>{p.name}</Link>{p.endsOn && <span className={`under${p.endsOn < today ? ' late' : ''}`}>{p.endsOn < today ? 'Was due to leave' : 'Leaves'} {formatDay(p.endsOn, 'short')}</span>}</th>
                <td data-label="Role">{PERSON_KINDS[p.kind]}</td>
                <td data-label="Can reach">{access.length ? <span>{plural(access.length, 'service')}{strong > 0 && <span className="under">{strong} as an owner or administrator</span>}</span> : <span className="quiet">Nothing recorded</span>}</td>
                <td data-label="Access review">{p.status === 'leaving' ? <Link to={`/app/people/${p.id}/offboarding`}>Leaving checklist</Link> : <StatusLabel tone={REVIEW_TONE[state]}>{REVIEW_STATE[state]}</StatusLabel>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      ) : <Empty title="Nobody is listed yet">Start with co-founders, developers and agencies, including anyone who has moved on but might still have a way in.</Empty>}
      {here.length === 1 && here[0]!.kind === 'founder' && <Empty title="Who else can get in?">Add co-founders, developers and agencies, including anyone who has moved on but might still have a way in. {ws.business.plan === 'free' && `Your plan covers ${most} people.`}</Empty>}
      {gone.length > 0 && (
        <Sect title="People who have left"><ul className="lines">{gone.map((p) => <li key={p.id}><Link to={`/app/people/${p.id}`}>{p.name}</Link><span className="quiet">{PERSON_KINDS[p.kind]}, left {formatDay(p.endsOn, 'short')}</span></li>)}</ul></Sect>
      )}
    </Page>
  );
}

function AddPerson() {
  const navigate = useNavigate();
  return <DialogButton look="main" label="Add someone" title="Add someone">{(close) => <PersonForm close={close} saved={(id) => void navigate(`/app/people/${id}`)} />}</DialogButton>;
}

function PersonForm({ person, close, saved }: { person?: Person; close: () => void; saved?: (id: string) => void }) {
  const { change } = useInside();
  const form = useForm(personInput, person ? bodyOf(personInput, person) : { name: '', kind: 'developer', email: '', endsOn: null, notes: '' }, async (v) => {
    const id = await (person ? change('PUT', `/people/${person.id}`, v) : change('POST', '/people', v));
    close();
    saved?.(id);
  }, person ? 'Saved' : 'Added. Now record what they can reach');
  return (
    <FormBox form={form} button={person ? 'Save' : 'Add them'} cancel={close}>
      {!person && <p>This only makes a note of them. It doesn’t send anything or let them sign in here.</p>}
      <TextField form={form} name="name" label="Name" hint="A person, or an agency." autoComplete="off" />
      <div className="pair">
        <SelectField form={form} name="kind" label="What are they to the business?" options={optionsOf(PERSON_KINDS)} />
        <DateField form={form} name="endsOn" label="Last day" hint="If you know it." />
      </div>
      <TextField form={form} name="email" label="Email address" type="email" hint="Optional. The one they use for your services, so you can recognise it in a list." />
      <AreaField form={form} name="notes" label="Notes" hint="Optional. What they work on, or where their contract is kept." />
    </FormBox>
  );
}

/* ---------- One person ---------- */

export function OnePerson() {
  const { ws, today, can, change } = useInside();
  const { id } = useParams();
  const navigate = useNavigate();
  const p = ws.people.find((x) => x.id === id);
  if (!p) return <NotThere what="That person" back="/app/people" />;
  const first = p.name.split(' ')[0]!;
  const access = ws.access.filter((a) => a.personId === p.id && a.status === 'active');
  const holds = ws.assets.filter((a) => a.owner === 'other' && a.ownerPersonId === p.id);
  const minds = ws.assets.filter((a) => a.responsiblePersonId === p.id);
  const tasks = openTasks(ws).filter((t) => t.personId === p.id);
  const decisions = ws.decisions.filter((d) => d.personId === p.id);
  const member = ws.members.find((m) => m.personId === p.id);
  const invited = ws.invites.some((i) => i.email === p.email);
  const checklist = ws.offboardings.find((o) => o.personId === p.id);
  const state = reviewState(p, ws.access, today);
  // With a last day close by, one checklist replaces a review of the same access.
  const going = tasks.some((t) => t.ruleKey === `person:${p.id}:leaving`);
  const review = !going && reviewDue(p, ws.access, today);
  return (
    <Page title={p.name} own back={{ to: '/app/people', label: 'People and access' }}
      status={p.status === 'left' ? <StatusLabel tone="not_asked">Left {formatDay(p.endsOn, 'short')}</StatusLabel> : p.status === 'leaving' ? <StatusLabel tone="improve">Leaving {formatDay(p.endsOn, 'short')}</StatusLabel> : going ? <StatusLabel tone="attention">{p.endsOn! < today ? 'Was due to leave' : 'Leaves'} {formatDay(p.endsOn, 'short')}</StatusLabel> : state !== 'none' && <StatusLabel tone={REVIEW_TONE[state]}>{state === 'current' ? 'Access reviewed' : review ? (state === 'due' ? 'Access review due' : 'Access review overdue') : 'Access to remove'}</StatusLabel>}
      intro={<p>{PERSON_KINDS[p.kind]}. {p.status === 'left' ? '' : access.length ? `Can reach ${plural(access.length, 'service')}.` : 'No access is recorded.'}</p>}
      actions={can.manage && (
        <>
          {review && <Go to={`/app/people/reviews?person=${p.id}`}>Review their access</Go>}
          {checklist ? <Go to={`/app/people/${p.id}/offboarding`}>{checklist.status === 'open' ? 'Open the leaving checklist' : 'See the leaving checklist'}</Go>
            : p.kind !== 'founder' && p.status === 'active' && <Go look={going ? 'main' : 'plain'} to={`/app/people/${p.id}/offboarding`}>{going ? 'Start the leaving checklist' : `${first} is leaving`}</Go>}
          <DialogButton label="Edit details" title={`Edit ${p.name}`}>{(close) => <PersonForm person={p} close={close} />}</DialogButton>
        </>
      )}>
      {tasks.length > 0 && <Sect title="What to do"><TaskLines tasks={tasks} ws={ws} today={today} /></Sect>}
      {p.status !== 'left' && (
        <Sect title={`What ${first} can reach`} action={can.manage && ws.assets.length > 0 && <DialogButton small label="Record access" title={`What can ${p.name} get into?`}>{(close) => <AccessForm personId={p.id} close={close} />}</DialogButton>}>
          {access.length ? (
            <ul className="lines">{access.map((x) => (
              <li key={x.id}><span><Link to={`/app/accounts/${x.assetId}`}>{nameOf(x.assetId, ws.assets)}</Link><span className="under">{ACCESS_LEVELS[x.level]}. <span className={x.endsOn && x.endsOn < today ? 'late' : undefined}>{until(x, today)}</span></span></span>{can.manage && <AccessButtons entry={x} />}</li>
            ))}</ul>
          ) : ws.assets.length ? <p className="quiet">Nothing recorded yet. Go through your accounts and add each one {first} can sign in to.</p> : <p className="quiet"><Link to="/app/accounts/add">Add your accounts</Link> first, then record which ones {first} can sign in to.</p>}
        </Sect>
      )}
      {holds.length > 0 && (
        <Sect title={`Held by ${first}`} note="The business doesn’t control these. If you fell out tomorrow, you could lose them.">
          <ul className="lines">{holds.map((a) => { const move = serviceById(a.serviceId)?.transfer; return <li key={a.id}><Link to={`/app/accounts/${a.id}`}>{a.name}</Link>{move && <Away href={move.url}>How to move it to the business</Away>}</li>; })}</ul>
        </Sect>
      )}
      {minds.length > 0 && <Sect title={`Looked after by ${first}`}><ul className="lines">{minds.map((a) => <li key={a.id}><Link to={`/app/accounts/${a.id}`}>{a.name}</Link></li>)}</ul></Sect>}
      {decisions.length > 0 && <Sect title="Past decisions" note="From access reviews."><Decisions list={decisions} /></Sect>}
      <Sect title="Details">
        <Facts items={[
          ['Email address', p.email],
          ['Last day', p.endsOn && formatDay(p.endsOn)],
          ['Last access review', p.reviewedAt && formatDay(p.reviewedAt)],
          can.manage && ['Can sign in here', member ? <Link key="m" to="/app/settings/team">Yes, as {ROLES[member.role].label.toLowerCase()}</Link> : invited ? 'Invited, but hasn’t joined yet' : 'No'],
          p.notes !== '' && ['Notes', <Typed key="n" text={p.notes} />],
        ]} />
      </Sect>
      {can.manage && p.id !== ws.members.find((m) => m.userId === ws.me.userId)?.personId && (
        <Sect title="Added by mistake?">
          <div className="row"><AskFirst look="plain" small label="Delete from the register" title={`Delete ${p.name}?`} confirm="Delete" done="Deleted" work={async () => { await change('DELETE', `/people/${p.id}`); void navigate('/app/people'); }}>
            <p>This deletes their details, what they can reach, past decisions about them, their unfinished tasks and any leaving checklist. It doesn’t remove them from any service. The record of who did what still shows their name.</p>
            {p.status !== 'left' && access.length > 0 && <p><strong>If they’re really leaving, use the leaving checklist instead.</strong> It makes sure nothing is missed, and keeps a record.</p>}
          </AskFirst></div>
        </Sect>
      )}
    </Page>
  );
}

function Decisions({ list, people }: { list: Decision[]; people?: boolean }) {
  const { ws } = useInside();
  return (
    <ul className="tasks">{list.map((d) => (
      <li key={d.id}>
        <p><strong>{people && `${nameOf(d.personId, ws.people, 'Someone since deleted')}, `}{nameOf(d.assetId, ws.assets, 'an account since removed')}</strong> {DECISIONS[d.decision].charAt(0).toLowerCase()}{DECISIONS[d.decision].slice(1)}</p>
        {d.note && <Typed text={d.note} />}
        <p className="quiet">{d.by}, <When at={d.at} /></p>
      </li>
    ))}</ul>
  );
}

/* ---------- Access reviews ---------- */

export function Reviews() {
  const { ws, today, can } = useInside();
  const due = reviewsDue(ws, today).sort((a, b) => (a.reviewedAt ?? '').localeCompare(b.reviewedAt ?? ''));
  const asked = new URLSearchParams(location.search).get('person');
  const [open, setOpen] = useState<string | null>(asked ?? (due.length === 1 ? due[0]!.id : null));
  const [shown, setShown] = useState(20);
  const current = ws.people.filter((p) => reviewState(p, ws.access, today) === 'current').sort((a, b) => a.reviewedAt!.localeCompare(b.reviewedAt!));
  const past = [...ws.decisions].sort((a, b) => b.at.localeCompare(a.at));
  // Deciding isn't doing. These stay here until somebody says the access has really gone.
  const overdue = ws.access.filter((a) => a.status === 'active' && a.endsOn && a.endsOn < today && ws.people.some((p) => p.id === a.personId && p.status === 'active'));
  const row = (p: Person) => (
    <li key={p.id}>
      <h3>{can.manage ? <button type="button" className="unfold" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>{p.name}<Icon name="down" /></button> : <Link to={`/app/people/${p.id}`}>{p.name}</Link>}</h3>
      <p className="quiet">{PERSON_KINDS[p.kind]}. {p.reviewedAt ? `Last reviewed ${formatDay(p.reviewedAt, 'short')}.` : 'Never reviewed.'} {reviewState(p, ws.access, today) === 'current' && `Next due ${formatDay(addDays(p.reviewedAt!, REVIEW_EVERY_DAYS), 'short')}.`}</p>
      {open === p.id && can.manage && <div className="stack unfolded"><ReviewForm person={p} close={() => setOpen(null)} /></div>}
    </li>
  );
  return (
    <Page title="People and access" tabs={<PeopleTabs />} intro={<p>Every three months, look at what each person can reach and decide whether they still need it. Access that made sense in March is often forgotten by June.</p>}>
      <Sect title="Due now">{due.length ? <ul className="tasks">{due.map(row)}</ul> : <p>Nothing is due. {current.length ? `The next one is on ${formatDay(addDays(current[0]!.reviewedAt!, REVIEW_EVERY_DAYS))}.` : 'Once you’ve recorded what people can reach, their reviews appear here.'}</p>}</Sect>
      {overdue.length > 0 && (
        <Sect title="Still to be removed" note="Their access has run out, or you decided they no longer need it. Remove them at the provider, then record it here.">
          <ul className="lines">{overdue.map((x) => <li key={x.id}><span><Link to={`/app/people/${x.personId}`}>{nameOf(x.personId, ws.people)}</Link>, {nameOf(x.assetId, ws.assets)}<span className="under late">{until(x, today)}</span></span>{can.manage && <AccessButtons entry={x} />}</li>)}</ul>
        </Sect>
      )}
      {current.length > 0 && <Sect title="Up to date"><ul className="tasks">{current.map(row)}</ul></Sect>}
      <Sect title="Past decisions" note="Kept as a record of what was decided, by whom and why.">
        {past.length ? <Decisions people list={past.slice(0, shown)} /> : <p className="quiet">None yet.</p>}
        {past.length > shown && <div className="row"><Button look="plain" onClick={() => setShown(shown + 20)}>Show more</Button></div>}
      </Sect>
    </Page>
  );
}

const CHOICES = [['keep', 'Keep it'], ['reduce', 'Give them less'], ['remove', 'Remove it']] as const;
const why = (id: string) => `${id}-why`;

function ReviewForm({ person, close }: { person: Person; close: () => void }) {
  const { ws, today, change } = useInside();
  // The list is fixed when the form opens, so it doesn't shift underneath somebody halfway through.
  const [rows] = useState(() => ws.access.filter((a) => a.personId === person.id && a.status === 'active'));
  const [schema] = useState(() => z.object(Object.fromEntries(rows.flatMap((r) => [[r.id, z.enum(['keep', 'reduce', 'remove'], 'Decide on this one.')], [why(r.id), z.string().trim().max(400, 'Keep this under 400 characters.')]]))) as unknown as z.ZodType<Record<string, string>, Record<string, string>>);
  const form = useForm(schema, Object.fromEntries(rows.flatMap((r) => [[r.id, ''], [why(r.id), '']])), async (v) => {
    await change('POST', `/people/${person.id}/review`, { decisions: rows.map((r) => ({ accessId: r.id, decision: v[r.id], note: v[why(r.id)] })) });
    close();
  }, 'Review saved');
  const first = person.name.split(' ')[0]!;
  return (
    <FormBox form={form} button="Save the review" cancel={close}>
      <p>Look at each service’s own list of people first, in case something has changed since you recorded it.</p>
      {rows.map((r) => {
        const asset = ws.assets.find((a) => a.id === r.assetId);
        const people = serviceById(asset?.serviceId ?? null)?.people;
        const picked = form.values[r.id];
        return (
          <div className="stack" key={r.id}>
            <ChoiceField inline form={form} name={r.id} options={CHOICES} label={asset?.name ?? 'An account'}
              hint={<>{ACCESS_LEVELS[r.level]}. {until(r, today)}. {people && <Away href={people.url}>See who’s in it</Away>}</>} />
            {(picked === 'reduce' || picked === 'remove') && <TextField form={form} name={why(r.id)} label="Why?" hint={picked === 'remove' ? `Optional. We’ll add a task to remove ${first}, which stays open until you’ve done it.` : 'Optional. Say what they should have instead. We’ll add a task for it.'} />}
          </div>
        );
      })}
    </FormBox>
  );
}
