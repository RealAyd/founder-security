import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { questionsFor } from '../../shared/assessment/engine.ts';
import { QUESTIONS, type QuestionId } from '../../shared/assessment/questions.ts';
import { AREA_IDS, AREAS, type AreaId } from '../../shared/assessment/types.ts';
import { serviceById } from '../../shared/catalogue/services.ts';
import { formatDay, plural } from '../../shared/dates.ts';
import { HIGH, LEVELS, levelOf, pressing } from '../../shared/levels.ts';
import { evidenceInput, type Task, taskInput, type Workspace } from '../../shared/model.ts';
import { byPriority, deriveTasks, known, openTasks } from '../../shared/tasks.ts';
import { Icon, StatusLabel } from '../../ui/icons.tsx';
import { readSaved } from '../../ui/saved-check.ts';
import { ActButton, Button } from '../parts/act.tsx';
import { AnswerRow } from '../parts/answer.tsx';
import { AssignForm } from '../parts/assign.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, DateField, FormBox, optionsOf, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Away, Empty, Go, Page, Sect, Tabs, Typed } from '../parts/page.tsx';
import { assigneeOptions, DialogButton, nameOf } from '../parts/records.tsx';
import { givenTo, TaskLevel, taskMeta } from '../parts/task.tsx';
import { useInside } from '../session.tsx';

const TABS: [string, string][] = [['/app/plan', 'To do'], ['/app/plan/finished', 'Finished'], ['/app/plan/answers', 'Your answers']];
const PlanTabs = () => { const { can } = useInside(); return <Tabs label="Action plan" items={can.read ? TABS : TABS.slice(0, 2)} />; };

/** Some tasks can only be finished by changing the record they're about. This is where that happens. */
function wayOn(t: Task): { to: string; label: string } | null {
  const [what, id, rule] = (t.ruleKey ?? '').split(':');
  switch (what) {
    case 'asset': return { to: `/app/accounts/${id}/edit`, label: rule === 'renewal' ? 'Update the renewal date' : 'Fill in the details' };
    case 'person': return rule === 'review' ? { to: '/app/people/reviews', label: 'Review their access' } : { to: `/app/people/${id}/offboarding`, label: 'Start the checklist' };
    case 'offboarding': return { to: `/app/people/${t.personId}/offboarding`, label: 'Open the checklist' };
    case 'credential': return { to: `/app/credentials/${id}`, label: 'Open its steps' };
    case 'finding': return { to: `/app/help/findings/${id}`, label: 'Read the finding' };
    case 'request': return { to: `/app/help/${id}`, label: 'Read the quote' };
    case 'problem': return t.link ? { to: t.link, label: 'Look again, or leave it as it is' } : null;
    default: return null;
  }
}

/** The provider's own page for the job in hand, when we know one. */
function officialPage(t: Task, ws: Workspace): { url: string; label: string } | null {
  const service = serviceById(ws.assets.find((a) => a.id === t.assetId)?.serviceId ?? null);
  const [what, , rule] = (t.ruleKey ?? '').split(':');
  const guide = what === 'access' ? service?.people : rule === 'two-step' ? service?.secure : rule === 'recovery' ? service?.recovery : rule === 'owner' ? service?.transfer : undefined;
  return service && guide ? { url: guide.url, label: `${service.name}’s own instructions` } : null;
}

export function Plan() {
  const { ws, today, can } = useInside();
  const [params, setParams] = useSearchParams();
  const area = AREA_IDS.find((a) => a === params.get('area'));
  const chosen = params.get('task');
  const all = openTasks(ws);
  const open = area ? all.filter((t) => t.area === area) : all;
  const waiting = open.filter((t) => t.status === 'waiting');
  const urgent = open.filter((t) => t.status === 'open' && t.priority >= HIGH);
  const rest = open.filter((t) => t.status === 'open' && t.priority < HIGH);
  // "Urgent and high", or whichever of the two there are. The same words as on each task.
  const levels = (tasks: Task[]) => { const [first, ...others] = [...new Set(tasks.map((t) => LEVELS[levelOf(t.priority)]))]; return [first, ...others.map((l) => l.toLowerCase())].join(' and '); };
  const first = pressing(all.map((t) => t.priority));
  // Whether "done" can be recorded here, or has to happen on the record itself.
  const elsewhere = useMemo(() => new Set(can.read ? deriveTasks(ws, today).filter((d) => !d.resolve).map((d) => d.key) : []), [ws, today, can.read]);

  const set = (key: string, value: string | null) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p; }, { replace: true, preventScrollReset: true });
  const list = (tasks: Task[]) => <ul className="tasks">{tasks.map((t) => <TaskRow key={t.id} task={t} open={chosen === t.id} toggle={() => set('task', chosen === t.id ? null : t.id)} elsewhere={elsewhere.has(t.ruleKey ?? '')} />)}</ul>;
  const missing = chosen !== null && !all.some((t) => t.id === chosen);

  return (
    <Page title={can.read ? 'Action plan' : 'Your tasks'} tabs={<PlanTabs />}
      intro={<p>{all.length ? `${plural(all.length, 'thing')} to do${first ? `: ${first}` : ''}. ${can.read ? `The order is ours, worked out from what you’ve recorded${ws.websites.length ? `, what we saw on your website${ws.websites.length > 1 ? 's' : ''}` : ''} and how much is at stake.` : `${ws.business.name} has asked you to help with these.`}` : 'Nothing to do right now.'}</p>}
      actions={can.read && <>{can.manage && <DialogButton look="main" label="Add your own task" title="Add a task">{(close) => <TaskForm close={close} />}</DialogButton>}{all.length > 0 && <Go look="plain" to="/app/reports/action-plan">Download the plan</Go>}</>}>
      {missing && <p className="note">That task is finished, or it no longer applies. <Link to="/app/plan/finished">See finished tasks</Link></p>}
      {can.read && all.length > 6 && (
        <div className="filters no-print"><div className="field"><label htmlFor="area">Show</label>
          <select id="area" className="select" value={area ?? ''} onChange={(e) => set('area', e.target.value || null)}><option value="">All {all.length} tasks</option>{AREA_IDS.map((a) => [a, all.filter((t) => t.area === a).length] as const).filter(([, n]) => n).map(([a, n]) => <option key={a} value={a}>{AREAS[a].label} ({n})</option>)}</select>
        </div></div>
      )}
      {!open.length && (all.length ? <Empty title={`Nothing to do in ${AREAS[area!].label.toLowerCase()}`} action={<Button look="plain" onClick={() => set('area', null)}>Show everything</Button>} />
        : <Empty title="You’re up to date" action={can.manage && !ws.assets.length && <Go to="/app/accounts/add">Add your accounts</Go>}>{can.read ? 'New tasks appear here when something you’ve recorded needs action, or a date comes round.' : 'When someone gives you a task, it will appear here.'}</Empty>)}
      {waiting.length > 0 && <Sect title={can.manage ? 'Waiting for you to confirm' : 'Sent for confirmation'} note={can.manage ? 'Someone says these are done. Check, then record them.' : 'You’ve said these are done. Someone at the business will check.'}>{list(waiting)}</Sect>}
      {urgent.length > 0 && <Sect title={levels(urgent)} note="Each of these could cost you access, money or customer data.">{list(urgent)}</Sect>}
      {rest.length > 0 && <Sect title={levels(rest)} note={can.read ? 'Worth doing, but nothing here could stop the business on its own.' : undefined}>{list(rest)}</Sect>}
    </Page>
  );
}

function TaskRow({ task: t, open, toggle, elsewhere }: { task: Task; open: boolean; toggle: () => void; elsewhere: boolean }) {
  const { ws, today, can } = useInside();
  const row = useRef<HTMLLIElement>(null);
  const [linked] = useState(open);
  // Arriving from a link on another page puts the task in view, already open.
  useEffect(() => { if (linked) row.current?.scrollIntoView({ block: 'center' }); }, [linked]);
  const official = officialPage(t, ws);
  return (
    <li ref={row}>
      <h3><button type="button" className="unfold" aria-expanded={open} onClick={toggle}>{t.title}<Icon name="down" /></button></h3>
      <p className="quiet"><TaskLevel task={t} /> {taskMeta(t, ws, today)}{t.status === 'waiting' && t.closedBy && ` ${t.closedBy === ws.members.find((m) => m.userId === ws.me.userId)?.name ? 'You' : t.closedBy} said it’s done.`}</p>
      {open && (
        <div className="stack unfolded">
          {t.why && <Typed text={t.why} />}
          {t.steps.length > 0 && <ol className="steps">{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
          {official && <p><Away href={official.url}>{official.label}</Away></p>}
          {t.status === 'waiting' && t.closedNote && <p className="note">“{t.closedNote}”</p>}
          <TaskActions task={t} elsewhere={elsewhere} />
          {can.read && t.assetId && <p className="quiet">About <Link to={`/app/accounts/${t.assetId}`}>{nameOf(t.assetId, ws.assets, 'an account')}</Link></p>}
        </div>
      )}
    </li>
  );
}

function TaskActions({ task: t, elsewhere }: { task: Task; elsewhere: boolean }) {
  const { ws, can, change } = useInside();
  const post = (what: string, body: unknown = {}) => change('POST', `/tasks/${t.id}/${what}`, body);
  const mine = t.assigneeId === ws.me.userId;
  const way = wayOn(t);

  if (t.kind === 'confirm_owner') {
    if (mine) return <div className="row"><DialogButton look="main" label="Answer" title={t.title}>{(close) => <DoneForm task={t} close={close} confirming />}</DialogButton></div>;
    return can.manage ? (
      <>
        <p>We’re waiting for {givenTo(t.assigneeId, ws) ?? 'someone'} to answer.</p>
        <div className="row"><AskFirst label="Stop asking" title="Stop asking about this?" confirm="Remove the request" done="Request removed" work={() => change('DELETE', `/tasks/${t.id}`)}><p>They won’t see it any more. You can ask someone else from the account’s page.</p></AskFirst></div>
      </>
    ) : null;
  }
  if (!can.read) return t.status === 'waiting' ? null : <div className="row"><DialogButton look="main" label="It’s done" title={t.title}>{(close) => <DoneForm task={t} close={close} />}</DialogButton></div>;
  if (!can.manage) return null;
  return (
    <div className="row">
      {elsewhere && way ? <Go to={way.to}>{way.label}</Go>
        : t.status === 'waiting' ? <ActButton work={() => post('done')} done="Recorded as done">Yes, it’s done</ActButton>
        : <DialogButton look="main" label="Mark as done" title={t.title}>{(close) => <DoneForm task={t} close={close} />}</DialogButton>}
      {t.status === 'waiting' && <ActButton look="plain" work={() => post('reopen')} done="Sent back">Not yet, send it back</ActButton>}
      <DialogButton label={t.assigneeId ? 'Give to someone else' : 'Give to someone'} title="Who should do this?">{(close) => <AssignForm to={t.assigneeId} what="a task" save={(assigneeId) => post('assign', { assigneeId })} close={close} />}</DialogButton>
      {t.kind === 'manual' && <DialogButton look="link" label="Edit" title="Edit this task">{(close) => <TaskForm task={t} close={close} />}</DialogButton>}
      {t.kind === 'manual'
        ? <AskFirst label="Delete" title="Delete this task?" confirm="Delete task" done="Task deleted" work={() => change('DELETE', `/tasks/${t.id}`)}><p>{t.title}</p></AskFirst>
        : t.status === 'open' && !t.ruleKey?.startsWith('problem:') && <DialogButton look="link" label="Not needed" title="Why isn’t this needed?">{(close) => <DismissForm task={t} close={close} />}</DialogButton>}
    </div>
  );
}

const doneInput = z.object(evidenceInput.shape);
function DoneForm({ task: t, close, confirming }: { task: Task; close: () => void; confirming?: boolean }) {
  const { change, can } = useInside();
  const form = useForm(doneInput, { note: '', url: '' }, async (v) => { await change('POST', `/tasks/${t.id}/done`, v); close(); }, can.read || confirming ? 'Recorded' : 'Sent for confirmation');
  return (
    <FormBox form={form} button={confirming ? 'Yes, these details are right' : can.read ? 'Record as done' : 'Tell them it’s done'} cancel={close}>
      {confirming ? <p>Only confirm what you’ve seen for yourself. If something is wrong, tell whoever asked you before you confirm.</p>
        : can.read ? <p>This also updates the record behind it. You can leave the note empty.</p> : <p>Someone at the business will check, then record it as done.</p>}
      <AreaField form={form} name="note" label={confirming ? 'Who holds the account?' : 'What did you do?'} hint={confirming ? 'For example, “It’s registered to the company, using our shared email address”. Never include a password or code.' : 'Optional. It helps whoever looks at this next. Never include a password, key or code.'} />
      <TextField form={form} name="url" label="Link to evidence" type="url" hint="Optional. Starts with https://" />
    </FormBox>
  );
}

const dismissInput = z.object({ note: z.string().trim().min(3, 'Say why it isn’t needed, so you remember later.').max(400) });
function DismissForm({ task: t, close }: { task: Task; close: () => void }) {
  const { change } = useInside();
  const form = useForm(dismissInput, { note: '' }, async (v) => { await change('POST', `/tasks/${t.id}/dismiss`, v); close(); }, 'Marked as not needed');
  return (
    <FormBox form={form} button="Mark as not needed" cancel={close}>
      <p>“{t.title}” will move to your finished list with your reason, and stop counting. You can bring it back at any time.</p>
      <AreaField form={form} name="note" label="Your reason" />
    </FormBox>
  );
}

function TaskForm({ task: t, close }: { task?: Task; close: () => void }) {
  const { ws, change, today } = useInside();
  const form = useForm(taskInput, t ? { title: t.title, detail: t.why, area: t.area, dueOn: t.dueOn, assigneeId: t.assigneeId } : { title: '', detail: '', area: 'ownership', dueOn: null, assigneeId: null }, async (v) => {
    await (t ? change('PUT', `/tasks/${t.id}`, v) : change('POST', '/tasks', v));
    close();
  }, t ? 'Task saved' : 'Task added');
  return (
    <FormBox form={form} button={t ? 'Save' : 'Add task'} cancel={close}>
      <TextField form={form} name="title" label="What needs doing?" />
      <AreaField form={form} name="detail" label="Details" hint="Optional. Never include a password, key or code." />
      <div className="pair">
        <SelectField form={form} name="area" label="Area" options={optionsOf(AREAS)} />
        <DateField form={form} name="dueOn" label="Due" min={t?.dueOn && t.dueOn < today ? undefined : today} />
      </div>
      <SelectField form={form} name="assigneeId" label="Who’s doing it?" empty="Nobody in particular" options={assigneeOptions(ws)} />
    </FormBox>
  );
}

/* ---------- Finished ---------- */

export function Finished() {
  const { ws, can, change } = useInside();
  const [shown, setShown] = useState(30);
  const finished = ws.tasks.filter((t) => t.status === 'done' || t.status === 'dismissed').sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? '') || byPriority(a, b));
  return (
    <Page title={can.read ? 'Action plan' : 'Your tasks'} intro={<p>{finished.length ? `${plural(finished.length, 'task')} finished or set aside.` : 'Nothing is finished yet.'}</p>} tabs={<PlanTabs />}>
      {!finished.length && <Empty title="Finished tasks collect here">Each one keeps who did it, when, and any note or evidence. It becomes your record of what has been put right.</Empty>}
      <ul className="tasks">{finished.slice(0, shown).map((t) => {
        const evidence = ws.evidence.filter((e) => e.taskId === t.id && e.url);
        return (
          <li key={t.id}>
            <h2 className="own">{t.title}</h2>
            <p className="quiet"><StatusLabel tone={t.status === 'done' ? 'good' : 'not_asked'}>{t.status === 'done' ? 'Done' : 'Not needed'}</StatusLabel> {[t.closedAt && formatDay(t.closedAt, 'short'), t.closedBy].filter(Boolean).join(', ')}</p>
            {t.closedNote && <Typed text={t.closedNote} />}
            {evidence.map((e) => <p key={e.id}><Away href={e.url}>{e.url.replace('https://', '')}</Away></p>)}
            {can.manage && (t.status === 'dismissed' || t.kind === 'manual') && <div className="row"><ActButton look="link" work={() => change('POST', `/tasks/${t.id}/reopen`)} done="Back on your plan">Put it back on the plan</ActButton></div>}
          </li>
        );
      })}</ul>
      {finished.length > shown && <div className="row"><Button look="plain" onClick={() => setShown(shown + 30)}>Show more</Button></div>}
    </Page>
  );
}

/* ---------- The answers behind the plan ---------- */

const ALL_IDS = QUESTIONS.map((q) => q.id);

export function Answers() {
  const { ws, today, can, change } = useInside();
  const [saved] = useState(() => readSaved().answers);
  const questions = questionsFor(ALL_IDS, ws.business.context);
  const states = questions.map((q) => ({ q, known: known(ws, q.id as QuestionId, today) }));
  const left = states.filter((s) => !s.known).length;
  const fresh = Object.fromEntries(Object.entries(saved).filter(([id]) => !ws.facts[id]));
  const count = Object.keys(fresh).length;
  return (
    <Page title="Action plan" tabs={<PlanTabs />} intro={<p>Your plan is built from your register and these answers. Change one whenever something changes, and the plan follows. {left > 0 && `${plural(left, 'question')} ${left === 1 ? 'hasn’t' : 'haven’t'} been answered yet.`}</p>}>
      {can.manage && count > 0 && (
        <div className="note is-good stack"><p>You answered {plural(count, 'question')} in a free check on this device that aren’t here yet.</p><ActButton small work={() => change('POST', '/facts/import', { answers: fresh })} done="Answers added">Add {count === 1 ? 'that answer' : 'those answers'}</ActButton></div>
      )}
      {AREA_IDS.map((area: AreaId) => {
        const mine = states.filter((s) => s.q.area === area);
        return mine.length > 0 && (
          <Sect key={area} title={AREAS[area].label} note={`${AREAS[area].short.charAt(0).toUpperCase()}${AREAS[area].short.slice(1)}.`}>
            <ul className="tasks">{mine.map(({ q, known: k }) => <AnswerRow key={q.id} id={q.id as QuestionId} known={k} />)}</ul>
          </Sect>
        );
      })}
    </Page>
  );
}
