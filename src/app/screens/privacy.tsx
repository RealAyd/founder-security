import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import { z } from 'zod';
import { formatDay } from '../../shared/dates.ts';
import { saveFile } from '../../ui/save-file.ts';
import { api, get } from '../api.ts';
import { ActButton, Toggle } from '../parts/act.tsx';
import { AreaField, ChoiceField, FormBox, TextField, useForm } from '../parts/form.tsx';
import { Go, Page, Sect } from '../parts/page.tsx';
import { RecordList } from '../parts/record-list.tsx';
import { DialogButton, nameOf, When } from '../parts/records.tsx';
import { SettingsTabs } from '../parts/tabs.tsx';
import { useInside } from '../session.tsx';

export function Privacy() {
  const { ws, can, today, change } = useInside();
  if (!can.manage) return <Navigate to="/app/settings" replace />;
  const download = async () => { const copy = await get(`/b/${ws.business.id}/export`); saveFile(JSON.stringify(copy, null, 2), `everything-${today}.json`, 'application/json'); };
  return (
    <Page title="Privacy and data" tabs={<SettingsTabs />} intro={<p>Who can look at your records, and how to take them with you or delete them.</p>}>
      <SupportAccess />
      <Sect title="The assistant">
        <Toggle on={ws.business.assistantServices} label="Tell the AI which services I use, such as Stripe or GitHub" hint="Its answers can be more exact. The names you’ve given your accounts, your people and your notes are never sent, whichever you choose."
          save={(services) => change('PATCH', '/assistant-settings', { services })} done="Saved" />
      </Sect>
      <Sect title="Who did what">
        <p>Every change anyone makes is written down with their name and the time, including anything our own team opens. Nobody can edit it.</p>
        <div className="row"><Go small look="plain" to="/app/settings/record">See the record</Go></div>
      </Sect>
      <Sect title="A copy of everything">
        <p>One file with all we hold about {ws.business.name}. It’s meant for moving to another tool. For something to read, use <Link to="/app/reports">Reports</Link>.</p>
        <p>There are no passwords in it, but it does show who can get into what, so keep it somewhere safe.</p>
        <div className="row"><ActButton small look="plain" work={download} done="Saved to your downloads">Download everything</ActButton></div>
      </Sect>
      <Sect title="Delete this business">
        <p>Everything recorded here goes at once, for everybody in your team. Copies in our backups are gone within 30 days. If you’ve bought anything, tax law makes us keep a note of what it was, the price and the date. It won’t have your name on it.</p>
        {can.own ? <div className="row"><DialogButton small label={`Delete ${ws.business.name}`} title={`Delete ${ws.business.name}?`}>{(close) => <DeleteForm close={close} />}</DialogButton></div> : <p className="quiet">Only an owner can do this.</p>}
      </Sect>
    </Page>
  );
}

function DeleteForm({ close }: { close: () => void }) {
  const { ws } = useInside();
  const { id, name } = ws.business;
  const right = z.object({ name: z.string().trim().refine((x) => x === name, 'Type the business name exactly as it’s shown.') });
  // Starting again from an empty page makes sure nothing about it is left in memory.
  const form = useForm(right, { name: '' }, async (v) => { await api('DELETE', `/b/${id}`, v); location.assign('/app'); await new Promise(() => {}); });
  return (
    <FormBox form={form} button="Delete it for good" look="danger" working="Deleting" cancel={close}>
      <p>This can’t be undone, and we can’t get it back for you. Download a copy first if you might need it.</p>
      {ws.business.plan !== 'free' && <p>What you’ve paid for goes with it.</p>}
      <TextField form={form} name="name" label={<>Type <strong>{name}</strong> to confirm</>} />
    </FormBox>
  );
}

/* ---------- Letting our support team look ---------- */

type Grant = { id: string; grantedBy: string; reason: string; createdAt: string; expiresAt: string; revokedAt: string | null; active: boolean };
const grantInput = z.object({ days: z.enum(['1', '3', '7']), reason: z.string().trim().max(300) });

function SupportAccess() {
  const { ws, can } = useInside();
  const path = `/b/${ws.business.id}/support-access`;
  const client = useQueryClient();
  const again = () => client.invalidateQueries({ queryKey: ['support', ws.business.id] });
  const { data } = useQuery({ queryKey: ['support', ws.business.id], queryFn: async () => (await get<{ grants: Grant[] }>(path)).grants });
  const open = data?.find((g) => g.active);
  const before = data?.filter((g) => !g.active) ?? [];
  return (
    <Sect title="Our support team">
      <p>Nobody here can see your records unless you let them. If you need help with something on your screen, you can let us look for a few days.</p>
      {open ? (
        <div className="note is-warning stack">
          <p><strong>Our support team can look until <When at={open.expiresAt} />.</strong> {nameOf(open.grantedBy, ws.members.map((m) => ({ id: m.userId, name: m.name || m.email })), 'Someone')} allowed it{open.reason ? `: ${open.reason}` : '.'}</p>
          <ActButton small work={async () => { await api('DELETE', path); await again(); }} done="They can’t look any more">Stop it now</ActButton>
        </div>
      ) : can.own ? <div className="row"><DialogButton small label="Let support look" title="Let our support team look?">{(close) => <GrantForm path={path} close={async () => { await again(); close(); }} cancel={close} />}</DialogButton></div> : <p className="quiet">Only an owner can allow this.</p>}
      {before.length > 0 && <p className="quiet">Last allowed on {formatDay(before[0]!.createdAt)}. It ended on {formatDay(before[0]!.revokedAt ?? before[0]!.expiresAt)}.</p>}
    </Sect>
  );
}

function GrantForm({ path, close, cancel }: { path: string; close: () => Promise<void>; cancel: () => void }) {
  const form = useForm(grantInput, { days: '1', reason: '' }, async ({ days, reason }) => { await api('POST', path, { days: Number(days), reason }); await close(); }, 'Support can look now');
  return (
    <FormBox form={form} button="Allow it" cancel={cancel}>
      <p>They’ll be able to read what you’ve recorded, but not change it. There are no passwords here for them to find. Each time somebody looks, it goes in your record.</p>
      <ChoiceField form={form} name="days" label="For how long?" inline options={[['1', '1 day'], ['3', '3 days'], ['7', '7 days']]} />
      <AreaField form={form} name="reason" label="What should they look at? (optional)" rows={2} />
    </FormBox>
  );
}

/* ---------- The record ---------- */

export function ActivityRecord() {
  const { ws, can } = useInside();
  if (!can.manage) return <Navigate to="/app/settings" replace />;
  return (
    <Page title="Who did what" back={{ to: '/app/settings/privacy', label: 'Privacy and data' }} intro={<p>Everything anyone has done in {ws.business.name}, newest first.</p>}>
      <RecordList path={`/b/${ws.business.id}/record`} />
    </Page>
  );
}
