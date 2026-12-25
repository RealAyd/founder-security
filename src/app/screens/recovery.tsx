import { useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { question } from '../../shared/assessment/questions.ts';
import { addDays, daysBetween, formatDay } from '../../shared/dates.ts';
import { type Backup, backupInput, type Contact, contactInput } from '../../shared/model.ts';
import { canUseReport } from '../../shared/plans.ts';
import { READINESS, type ScenarioState, scenarioStates } from '../../shared/recovery.ts';
import { type ReportId, REPORTS } from '../../shared/reports.ts';
import { BACKUP_STALE_DAYS, known } from '../../shared/tasks.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { READINESS_TONE } from '../../ui/tones.ts';
import { Button } from '../parts/act.tsx';
import { AnswerRow } from '../parts/answer.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, DateField, FormBox, type Options, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Page, Sect } from '../parts/page.tsx';
import { assetOptions, bodyOf, DialogButton, nameOf } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

const DOCUMENTS: ReportId[] = ['emergency', 'recovery', 'handover', 'ownership'];

export function Recovery() {
  const { ws, today, can } = useInside();
  return (
    <Page title="Recovery" intro={<p>Could your business keep going if you lost your phone, your laptop or your technical co-founder tomorrow? Find out now, while nothing is wrong.</p>}>
      {scenarioStates(ws, today).map((s) => <Scenario key={s.id} scenario={s} />)}
      <Sect id="backups" title="Backups" note="A backup you’ve never restored is only a hope. Test each one, and we’ll tell you when the next test is due." action={can.manage && <DialogButton small label="Add a backup" title="Add a backup">{(close) => <BackupForm close={close} />}</DialogButton>}>
        {ws.backups.length ? <ul className="tasks">{ws.backups.map((b) => <BackupRow key={b.id} backup={b} />)}</ul> : <p className="quiet">None recorded. Start with your database, then your code and customer files. Copies kept by the same provider can be lost with the account, so at least one should be somewhere else.</p>}
      </Sect>
      <Sect id="contacts" title="Who to call" note="Printed in your emergency document." action={can.manage && <DialogButton small label="Add a contact" title="Add an emergency contact">{(close) => <ContactForm close={close} />}</DialogButton>}>
        {ws.contacts.length ? <ul className="lines">{ws.contacts.map((c) => <ContactRow key={c.id} contact={c} />)}</ul> : <p className="quiet">Nobody yet. Think of your domain registrar’s support line, a developer you trust, your bank, your accountant and whoever insures you.</p>}
      </Sect>
      <Sect title="Documents to keep safe" note="None of these contain a password. Print them, and tell someone you trust where they are.">
        <ul className="lines">{DOCUMENTS.map((id) => (
          <li key={id}><span><Link to={`/app/reports/${id}`}>{REPORTS[id].title}</Link><span className="under">{REPORTS[id].about}</span></span>{!canUseReport(ws.business.plan, id) && <span className="quiet">Part of Founder Essentials</span>}</li>
        ))}</ul>
      </Sect>
    </Page>
  );
}

function Scenario({ scenario: s }: { scenario: ScenarioState }) {
  const { ws, today, can } = useInside();
  const [open, setOpen] = useState(false);
  return (
    <Sect title={s.title} note={s.test}>
      <p><StatusLabel tone={READINESS_TONE[s.state]}>{s.verdict}</StatusLabel>{s.state !== 'unanswered' && s.state !== 'ready' && <span className="quiet"> {s.ready} of {s.items.length} in place.</span>}</p>
      {open ? <ul className="tasks">{s.items.map((i) => <AnswerRow key={i.id} id={i.id} known={known(ws, i.id, today)} status={<p><StatusLabel tone={READINESS_TONE[i.state]}>{READINESS[i.state]}</StatusLabel></p>} />)}</ul>
        : <ul className="lines">{s.items.map((i) => <li key={i.id}><span className="grow">{question(i.id).ask}</span><StatusLabel tone={READINESS_TONE[i.state]}>{READINESS[i.state]}</StatusLabel></li>)}</ul>}
      <div className="row no-print"><Button small look="plain" expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : can.manage ? (s.state === 'unanswered' ? 'Go through these' : 'Change your answers') : 'Show the answers'}</Button></div>
    </Sect>
  );
}

/* ---------- Backups ---------- */

function BackupRow({ backup: b }: { backup: Backup }) {
  const { ws, today, can, change } = useInside();
  const stale = !b.lastBackupOn || daysBetween(b.lastBackupOn, today) > BACKUP_STALE_DAYS;
  const next = b.lastRestoreOn ? addDays(b.lastRestoreOn, b.everyDays) : null;
  const due = !next || next < today;
  const save = (dates: Partial<Backup>) => change('PUT', `/backups/${b.id}`, { ...bodyOf(backupInput, b), ...dates });
  return (
    <li>
      <h3>{b.what}</h3>
      <p>{b.where ? `Kept in ${b.where}. ` : 'Where it’s kept isn’t recorded. '}{b.assetId && <>A copy of <Link to={`/app/accounts/${b.assetId}`}>{nameOf(b.assetId, ws.assets)}</Link>. </>}{b.notes}</p>
      <dl className="pairs">
        <div><dt>Newest copy</dt><dd><StatusLabel tone={stale ? (b.lastBackupOn ? 'attention' : 'unverified') : 'good'}>{b.lastBackupOn ? formatDay(b.lastBackupOn, 'short') : 'Not checked yet'}</StatusLabel></dd></div>
        <div><dt>Last test restore</dt><dd><StatusLabel tone={!b.lastRestoreOn ? 'improve' : due ? 'improve' : 'good'}>{b.lastRestoreOn ? formatDay(b.lastRestoreOn, 'short') : 'Never tested'}</StatusLabel></dd></div>
        <div><dt>Next test</dt><dd>{due ? 'Due now' : formatDay(next, 'short')}</dd></div>
      </dl>
      {can.manage && (
        <div className="row">
          {b.lastBackupOn !== today && <AskFirst safe small look="plain" label={<>There’s a new copy today<span className="sr"> of {b.what}</span></>} title={`Is there a copy of ${b.what} from today?`} confirm="Yes, I’ve seen it" done="Backup recorded" work={() => save({ lastBackupOn: today })}><p>Open the backup and look at the date and size of the newest copy. An empty one is a common surprise.</p></AskFirst>}
          {b.lastRestoreOn !== today && <AskFirst safe small look="plain" label={<>I tested a restore today<span className="sr"> of {b.what}</span></>} title={`Did you restore ${b.what} and check it?`} confirm="Yes, it worked" done="Restore test recorded" work={() => save({ lastRestoreOn: today })}><p>Say yes only if you restored a copy somewhere separate from your live application, opened it, and found recent information in it.</p></AskFirst>}
          <DialogButton look="link" label={<>Edit<span className="sr"> {b.what}</span></>} title={`Edit ${b.what}`}>{(close) => <BackupForm backup={b} close={close} />}</DialogButton>
          <AskFirst label={<>Remove<span className="sr"> {b.what}</span></>} title={`Remove ${b.what} from the list?`} confirm="Remove" done="Removed" work={() => change('DELETE', `/backups/${b.id}`)}><p>This only takes it off this list. It doesn’t delete the backup itself.</p></AskFirst>
        </div>
      )}
    </li>
  );
}

const EVERY: Options = [['30', 'Every month'], ['90', 'Every three months'], ['180', 'Every six months'], ['365', 'Every year']];
const backupForm = backupInput.extend({ everyDays: z.coerce.number<string>().int().min(7).max(365) });
function BackupForm({ backup: b, close }: { backup?: Backup; close: () => void }) {
  const { ws, change, today } = useInside();
  const first = ws.assets.find((a) => a.category === 'database');
  const form = useForm(backupForm, b ? { ...bodyOf(backupInput, b), everyDays: String(b.everyDays) } : { what: '', assetId: first?.id ?? null, where: '', lastBackupOn: null, lastRestoreOn: null, everyDays: '180', notes: '' }, async (v) => {
    await (b ? change('PUT', `/backups/${b.id}`, v) : change('POST', '/backups', v));
    close();
  }, b ? 'Saved' : 'Backup added');
  const options = b && !EVERY.some(([d]) => d === String(b.everyDays)) ? [[String(b.everyDays), `Every ${b.everyDays} days`] as const, ...EVERY] : EVERY;
  return (
    <FormBox form={form} button={b ? 'Save' : 'Add backup'} cancel={close}>
      <TextField form={form} name="what" label="What’s backed up?" hint="For example, “Customer database” or “Uploaded photos”." />
      <SelectField form={form} name="assetId" label="From which account?" empty="Not in the register" options={assetOptions(ws)} />
      <TextField form={form} name="where" label="Where are the copies kept?" hint="A place, not a password. For example, “A separate Google Drive folder”." />
      <div className="pair">
        <DateField form={form} name="lastBackupOn" label="Newest copy you’ve seen" max={today} />
        <DateField form={form} name="lastRestoreOn" label="Last time you tested one" hint="Leave empty if you never have." max={today} />
      </div>
      <SelectField form={form} name="everyDays" label="Remind me to test it" options={options} />
      <AreaField form={form} name="notes" label="Notes" hint="Optional. For example, who knows how to restore it." />
    </FormBox>
  );
}

/* ---------- Contacts ---------- */

function ContactRow({ contact: c }: { contact: Contact }) {
  const { can, change } = useInside();
  return (
    <li>
      <span className="grow"><strong>{c.name}</strong><span className="under">{c.purpose}</span></span>
      <span>{c.reach}</span>
      {can.manage && (
        <div className="row">
          <DialogButton look="link" label={<>Edit<span className="sr"> {c.name}</span></>} title={`Edit ${c.name}`}>{(close) => <ContactForm contact={c} close={close} />}</DialogButton>
          <AskFirst label={<>Remove<span className="sr"> {c.name}</span></>} title={`Remove ${c.name}?`} confirm="Remove" done="Contact removed" work={() => change('DELETE', `/contacts/${c.id}`)}><p>They won’t appear in your emergency document any more.</p></AskFirst>
        </div>
      )}
    </li>
  );
}

function ContactForm({ contact: c, close }: { contact?: Contact; close: () => void }) {
  const { change } = useInside();
  const form = useForm(contactInput, c ? bodyOf(contactInput, c) : { name: '', purpose: '', reach: '' }, async (v) => { await (c ? change('PUT', `/contacts/${c.id}`, v) : change('POST', '/contacts', v)); close(); }, c ? 'Saved' : 'Contact added');
  return (
    <FormBox form={form} button={c ? 'Save' : 'Add contact'} cancel={close}>
      <TextField form={form} name="name" label="Name" hint="A person, or a company’s support line." />
      <TextField form={form} name="purpose" label="When to call them" hint="For example, “If the website is down” or “If money is missing”." />
      <TextField form={form} name="reach" label="Phone number or email" />
    </FormBox>
  );
}
