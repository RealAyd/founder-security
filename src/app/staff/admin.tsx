import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { email, INCIDENT_STATUS, incidentInput, type IncidentStatus, SEVERITIES, STAFF_ROLES, type StaffRole } from '../../shared/model.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { SEVERITY_TONE } from '../../ui/tones.ts';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, CheckField, ChoiceField, FormBox, optionsOf, TextField, useForm } from '../parts/form.tsx';
import { Empty, Go, Page, Sect } from '../parts/page.tsx';
import { RecordList } from '../parts/record-list.tsx';
import { DialogButton, When } from '../parts/records.tsx';
import { Gone, Load, useDesk } from './frame.tsx';

/* ---------- Security incidents: ours, not the customers' ---------- */

type Incident = { id: string; title: string; severity: keyof typeof SEVERITIES; status: IncidentStatus; summary: string; affected: string; actions: string; personalData: boolean; discoveredAt: string; reportedAt: string | null; updatedAt: string };
/** The law gives 72 hours from when we knew, and it keeps running at weekends. */
const reportBy = (i: { discoveredAt: string }) => new Date(new Date(i.discoveredAt).getTime() + 72 * 3_600_000).toISOString();
const undecided = (i: Incident) => i.personalData && !i.reportedAt && i.status !== 'resolved';

export function Incidents() {
  return (
    <Page title="Security incidents" intro={<p>Anything that has put customers’ information, or this service, at risk. Write it down as soon as you know, even if you aren’t sure yet.</p>} actions={<Go to="/app/staff/incidents/new">Record an incident</Go>}>
      <Load<{ incidents: Incident[] }> path="/incidents">{({ incidents }) => (incidents.length ? (
        <Sect wide title="Newest first">
          <table className="cells">
            <thead><tr><th scope="col">What happened</th><th scope="col">How serious</th><th scope="col">Where it’s up to</th><th scope="col">Discovered</th></tr></thead>
            <tbody>{incidents.map((i) => (
              <tr key={i.id}>
                <th scope="row"><Link to={`/app/staff/incidents/${i.id}`}>{i.title}</Link></th>
                <td data-label="How serious"><StatusLabel tone={SEVERITY_TONE[i.severity]}>{SEVERITIES[i.severity]}</StatusLabel></td>
                <td data-label="Where it’s up to"><span>{INCIDENT_STATUS[i.status]}{undecided(i) && <span className="under late">Tell the ICO by <When at={reportBy(i)} />, or record why not</span>}</span></td>
                <td data-label="Discovered"><When at={i.discoveredAt} /></td>
              </tr>
            ))}</tbody>
          </table>
        </Sect>
      ) : <Empty title="None recorded" />)}</Load>
    </Page>
  );
}

export function EditIncident() {
  const { id } = useParams();
  if (!id) return <IncidentForm />;
  return <Load<{ incidents: Incident[] }> path="/incidents">{({ incidents }) => { const found = incidents.find((i) => i.id === id); return found ? <IncidentForm key={found.updatedAt} incident={found} /> : <Gone />; }}</Load>;
}

/** The browser's date and time box works in local time. We keep the exact moment. */
const toBox = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const fromBox = (local: string) => new Date(local).toISOString();
const incidentForm = incidentInput.extend({ discoveredAt: z.string().min(1, 'Enter when it was discovered.'), reportedAt: z.string() });

function IncidentForm({ incident: i }: { incident?: Incident }) {
  const { change } = useDesk();
  const navigate = useNavigate();
  const list = '/app/staff/incidents';
  const form = useForm(incidentForm, i ? { ...i, discoveredAt: toBox(i.discoveredAt), reportedAt: i.reportedAt ? toBox(i.reportedAt) : '' } : { title: '', severity: 'high', status: 'open', summary: '', affected: '', actions: '', personalData: false, discoveredAt: toBox(new Date().toISOString()), reportedAt: '' }, async (v) => {
    await change(i ? 'PUT' : 'POST', `/incidents${i ? `/${i.id}` : ''}`, { ...v, discoveredAt: fromBox(v.discoveredAt), reportedAt: v.reportedAt ? fromBox(v.reportedAt) : null });
    void navigate(list);
  }, 'Saved');
  const { personalData, discoveredAt, reportedAt } = form.values;
  return (
    <Page title={i ? i.title : 'Record an incident'} own={Boolean(i)} back={{ to: list, label: 'Security incidents' }}>
      <FormBox form={form} button="Save" cancel={() => void navigate(list)}>
        <TextField form={form} name="title" label="What happened, in one line" />
        <div className="pair">
          <ChoiceField form={form} name="severity" label="How serious is it?" options={optionsOf(SEVERITIES)} />
          <ChoiceField form={form} name="status" label="Where is it up to?" options={optionsOf(INCIDENT_STATUS)} />
        </div>
        <TextField form={form} name="discoveredAt" type="datetime-local" short label="When did we find out?" />
        <AreaField form={form} name="summary" rows={5} label="What we know" hint="What happened, when, and how it came to light. Never paste a key or a password." />
        <AreaField form={form} name="affected" rows={3} label="Who and what is affected" />
        <AreaField form={form} name="actions" rows={5} label="What we’ve done, and what’s next" hint="Put the date and time on each line." />
        <CheckField form={form} name="personalData" label="People’s personal information may have been seen, lost or changed" hint="Names, email addresses and messages all count." />
        {personalData && (
          <div className="inset">
            {discoveredAt && !reportedAt && <p className="note is-warning"><strong>Decide by <When at={reportBy({ discoveredAt: fromBox(discoveredAt) })} />.</strong> Unless it’s unlikely to put anybody at risk, the Information Commission (ICO) has to be told within 72 hours of us finding out. If the risk to people is high, they have to be told as well. If you decide not to report it, write down why above.</p>}
            <TextField form={form} name="reportedAt" type="datetime-local" short label="When was it reported to the ICO?" hint="Leave it empty if it hasn’t been." />
          </div>
        )}
      </FormBox>
    </Page>
  );
}

/* ---------- Our own record, and who works here ---------- */

export const StaffRecord = () => <Page title="Who did what" intro={<p>Everything our own people have done, newest first. Nobody can edit it. What customers do is only in their own record.</p>}><RecordList path="/staff/record" ours /></Page>;

type Colleague = { userId: string; name: string; email: string; role: StaffRole; since: string; lastSeenAt: string | null; passkeyOnly: boolean };
const ROLE_CHOICES = (Object.keys(STAFF_ROLES) as StaffRole[]).map((r) => [r, STAFF_ROLES[r].label, `${STAFF_ROLES[r].can}.`] as const);
const roleInput = z.object({ role: z.enum(['admin', 'reviewer', 'support']) });

export function StaffTeam() {
  const { change, me } = useDesk();
  return (
    <Page title="Staff access" intro={<p>Who can open these pages, and what they can do here. Give people the least they need, and take it away the day they leave.</p>} actions={<DialogButton look="main" label="Give someone access" title="Give someone access">{(close) => <AddForm close={close} />}</DialogButton>}>
      <Load<{ staff: Colleague[] }> path="/team">{({ staff }) => (
        <Sect title="Who has access">
          <ul className="lines">{staff.map((s) => {
            const name = s.name || s.email;
            return (
              <li key={s.userId}>
                <span className="grow">
                  <strong>{name}{s.userId === me.user.id && ' (you)'}</strong>{s.name && <span className="under">{s.email}</span>}<span className="under">{STAFF_ROLES[s.role].label}. {STAFF_ROLES[s.role].can}.</span>
                  <span className={`under${s.passkeyOnly ? '' : ' late'}`}>{s.passkeyOnly ? <>Passkeys only{s.lastSeenAt && <>, last here <When at={s.lastSeenAt} /></>}</> : s.userId === me.user.id ? 'You accept emailed codes as well as passkeys' : 'Can’t get in until they accept only passkeys'}</span>
                </span>
                {s.userId !== me.user.id && (
                  <span className="row">
                    <DialogButton look="link" label={<>Change role<span className="sr"> of {name}</span></>} title={`What should ${name} be able to do?`}>{(close) => <RoleForm colleague={s} close={close} />}</DialogButton>
                    <AskFirst label={<>Remove<span className="sr"> {name}</span></>} title={`Remove ${name}?`} confirm="Remove them" done="Removed" work={() => change('DELETE', `/team/${s.userId}`)}><p>They won’t be able to open any staff page from now on. Remember the other places they can get into, such as Cloudflare, Stripe, GitHub and our email.</p></AskFirst>
                  </span>
                )}
              </li>
            );
          })}</ul>
          {staff.length < 2 && <p className="note">A finding needs a second person to check it before a customer sees it, so reviews need at least two people here.</p>}
        </Sect>
      )}</Load>
      <Sect title="The public team page"><p>Reviewers are also named on <a href="/team">our team page</a>, with what qualifies them. That list is kept in the site’s own code, so that changing it leaves a trace. It’s separate from the access above.</p></Sect>
    </Page>
  );
}

function AddForm({ close }: { close: () => void }) {
  const { change } = useDesk();
  const form = useForm(roleInput.extend({ email }), { email: '', role: 'support' }, async (v) => { await change('POST', '/team', v); close(); }, 'Access given');
  return (
    <FormBox form={form} button="Give access" cancel={close}>
      <TextField form={form} name="email" type="email" label="Their email address" hint="They need to have signed in here once already. Use their work address, not a shared one." />
      <ChoiceField form={form} name="role" label="What should they be able to do?" options={ROLE_CHOICES} />
    </FormBox>
  );
}
function RoleForm({ colleague, close }: { colleague: Colleague; close: () => void }) {
  const { change } = useDesk();
  const form = useForm(roleInput, { role: colleague.role }, async (v) => { await change('PATCH', `/team/${colleague.userId}`, v); close(); }, 'Role changed');
  return <FormBox form={form} button="Change role" cancel={close}><ChoiceField form={form} name="role" label="Role" options={ROLE_CHOICES} /></FormBox>;
}
