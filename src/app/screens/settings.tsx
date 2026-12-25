import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import { z } from 'zod';
import { ContextFields } from '../../check/context.tsx';
import { formatDay } from '../../shared/dates.ts';
import { businessInput, inviteInput, type Member, type Role, ROLES } from '../../shared/model.ts';
import { ActButton } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { ChoiceField, FormBox, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Go, Page, Sect } from '../parts/page.tsx';
import { DialogButton } from '../parts/records.tsx';
import { SettingsTabs } from '../parts/tabs.tsx';
import { useInside } from '../session.tsx';

export function BusinessSettings() {
  const { can } = useInside();
  if (!can.manage) return <Navigate to={can.read ? '/app/settings/team' : '/app/settings/sign-in'} replace />;
  return (
    <Page title="Business settings" tabs={<SettingsTabs />}>
      <Sect title="About your business" note="This decides what we ask you, and what goes on your plan."><AboutForm /></Sect>
      <Sect title="Your projects"><p>Accounts can be grouped by the project they belong to. <Link to="/app/accounts/projects">See and change your projects</Link>.</p></Sect>
      <Sect title="Another business">
        <p>If you run more than one, keep them apart. Each has its own accounts, team and plan, and you switch between them at the top of the menu.</p>
        <div className="row"><Go small look="plain" to="/app/start">Add another business</Go></div>
      </Sect>
    </Page>
  );
}

function AboutForm() {
  const { ws, change } = useInside();
  const client = useQueryClient();
  const form = useForm(businessInput, { name: ws.business.name, context: ws.business.context }, async (v) => { await change('PATCH', '', v); await client.invalidateQueries({ queryKey: ['me'] }); }, 'Saved');
  return (
    <FormBox form={form} button="Save">
      <TextField form={form} name="name" label="Business name" autoComplete="organization" />
      <ContextFields value={form.values.context} onChange={(c) => form.set('context', c)} />
    </FormBox>
  );
}

/* ---------- Who can sign in ---------- */

const roles = (from: Role[]) => from.map((r) => [r, ROLES[r].label, `${ROLES[r].can}.`] as const);

export function Team() {
  const { ws, can, change } = useInside();
  if (!can.read) return <Navigate to="/app/settings/sign-in" replace />;
  const onlyOwner = ws.members.filter((m) => m.role === 'owner').length === 1;
  return (
    <Page title="Team" tabs={<SettingsTabs />} intro={<p>The people who can sign in here and see what you’ve recorded. Who can get into your other accounts is under <Link to="/app/people">People and access</Link>.</p>}
      actions={can.manage && <DialogButton look="main" label="Invite someone" title="Invite someone">{(close) => <InviteForm close={close} />}</DialogButton>}>
      <Sect title="Who can sign in">
        <ul className="lines">{ws.members.map((m) => <OneMember key={m.userId} member={m} />)}</ul>
        {can.own && onlyOwner && <p className="note">You’re the only owner. If you couldn’t sign in, nobody else could manage billing, let our support team help or close the account. If you have a co-founder you trust, make them an owner too.</p>}
      </Sect>
      {can.manage && ws.invites.length > 0 && (
        <Sect title="Invited, not joined yet">
          <ul className="lines">{ws.invites.map((i) => (
            <li key={i.id}>
              <span className="grow"><strong>{i.email}</strong><span className="under">{ROLES[i.role].label}. The invitation ends on {formatDay(i.expiresAt)}.</span></span>
              {(can.own || i.role !== 'admin') && <span className="row">
                <ActButton look="link" label={`Send the invitation to ${i.email} again`} done="Sent again" work={() => change('POST', '/invites', { email: i.email, role: i.role, personId: i.personId })}>Send again</ActButton>
                <AskFirst label="Cancel" title={`Cancel the invitation to ${i.email}?`} confirm="Cancel the invitation" done="Invitation cancelled" work={() => change('DELETE', `/invites/${i.id}`)}><p>The link in their email will stop working. Anything you’ve given them to do goes back to nobody.</p></AskFirst>
              </span>}
            </li>
          ))}</ul>
        </Sect>
      )}
    </Page>
  );
}

function OneMember({ member: m }: { member: Member }) {
  const { ws, can, change } = useInside();
  const you = m.userId === ws.me.userId;
  const name = m.name || m.email;
  const removable = !you && (can.own || (can.manage && m.role !== 'owner' && m.role !== 'admin'));
  return (
    <li>
      <span className="grow"><strong>{name}{you && ' (you)'}</strong>{m.name && <span className="under">{m.email}</span>}<span className="under">{ROLES[m.role].label}. {ROLES[m.role].can}.</span></span>
      <span className="row">
        {can.own && <DialogButton look="link" label={<>Change role<span className="sr"> of {name}</span></>} title={you ? 'Change your own role' : `What should ${name} be able to do?`}>{(close) => <RoleForm member={m} close={close} />}</DialogButton>}
        {removable && (
          <AskFirst label={<>Remove<span className="sr"> {name}</span></>} title={`Remove ${name}?`} confirm="Remove them" done="Removed" work={() => change('DELETE', `/members/${m.userId}`)}>
            <p>They won’t be able to open {ws.business.name} here from now on. What they’ve done stays in your record. If they’ve invited anyone who hasn’t joined yet, those invitations stop working too.</p>
            <p>This doesn’t touch your other accounts. {m.personId ? <>Check what they can still reach on <Link to={`/app/people/${m.personId}`}>their page</Link>.</> : <>Check those under <Link to="/app/people">People and access</Link>.</>}</p>
          </AskFirst>
        )}
      </span>
    </li>
  );
}

const roleInput = z.object({ role: z.enum(['owner', 'admin', 'viewer', 'contributor']) });
function RoleForm({ member, close }: { member: Member; close: () => void }) {
  const { change } = useInside();
  const client = useQueryClient();
  const form = useForm(roleInput, { role: member.role }, async (v) => { await change('PATCH', `/members/${member.userId}`, v); void client.invalidateQueries({ queryKey: ['me'] }); close(); }, 'Role changed');
  return <FormBox form={form} button="Change role" cancel={close}><ChoiceField form={form} name="role" label="Role" options={roles(['owner', 'admin', 'viewer', 'contributor'])} /></FormBox>;
}

function InviteForm({ close }: { close: () => void }) {
  const { ws, can, change } = useInside();
  const form = useForm(inviteInput, { email: '', role: 'viewer', personId: null }, async (v) => {
    const same = ws.people.find((p) => p.email && p.email.toLowerCase() === v.email);
    await change('POST', '/invites', { ...v, personId: v.personId ?? same?.id ?? null });
    close();
  }, 'Invitation sent');
  const people = ws.people.filter((p) => p.status !== 'left' && !ws.members.some((m) => m.personId === p.id)).map((p) => [p.id, p.name] as const);
  return (
    <FormBox form={form} button="Send the invitation" working="Sending" cancel={close}>
      <TextField form={form} name="email" label="Their email address" type="email" hint="The invitation only works with this address, and lasts 7 days." />
      <ChoiceField form={form} name="role" label="What should they be able to do?" options={roles(can.own ? ['contributor', 'viewer', 'admin'] : ['contributor', 'viewer'])} />
      {people.length > 0 && <SelectField form={form} name="personId" label="Are they already on your list of people?" empty="No, or not sure" options={people} hint="If they leave one day, we’ll remind you to remove them from here as well." />}
    </FormBox>
  );
}
