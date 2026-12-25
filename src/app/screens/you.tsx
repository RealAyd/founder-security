import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { brand } from '../../shared/brand.ts';
import { dayOf, formatDay, plural } from '../../shared/dates.ts';
import { email, personName } from '../../shared/model.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { saveFile } from '../../ui/save-file.ts';
import { api, get, post } from '../api.ts';
import { ActButton, Button, Toggle } from '../parts/act.tsx';
import { CodeForm } from '../parts/code.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { FormBox, TextField, useForm } from '../parts/form.tsx';
import { Facts, Loading, Page, Sect } from '../parts/page.tsx';
import { DialogButton, When } from '../parts/records.tsx';
import { SettingsTabs } from '../parts/tabs.tsx';
import { addPasskey, passkeysWork } from '../passkeys.ts';
import { type Me, useInside, useMe } from '../session.tsx';

type Security = {
  passkeys: { id: string; name: string; synced: boolean; createdAt: string; lastUsedAt: string | null }[];
  sessions: { id: string; device: string; method: 'code' | 'passkey' | 'recovery'; createdAt: string; lastSeenAt: string; current: boolean }[];
  recoveryCodesLeft: number;
  passkeyOnly: boolean;
};
const HOW = { code: 'with an emailed code', passkey: 'with a passkey', recovery: 'with a recovery code' };

/** Everything here is about you, so it's the same whichever business is open. */
export function You() {
  const { ws, me, can } = useInside();
  const client = useQueryClient();
  const mine = me.businesses.find((b) => b.id === ws.business.id);
  const onlyOwner = can.own && ws.members.filter((m) => m.role === 'owner').length === 1;
  return (
    <Page title="You and signing in" tabs={<SettingsTabs />}>
      <SignInSettings />
      {can.manage && (
        <Sect title="Emails" id="emails" note="We never say in an email what a problem is, or which account it’s about.">
          <Toggle on={mine?.emailReminders ?? false} label="Remind me about dates and open tasks" hint="Renewals, reviews and people’s last days when they come up, and a short count of what’s open on Mondays." done="Saved"
            save={async (emailReminders) => { await api('PATCH', `/b/${ws.business.id}/preferences`, { emailReminders }); await client.invalidateQueries({ queryKey: ['me'] }); }} />
          <p className="quiet">We’ll always email you about your own sign-in, and when somebody gives you something to do.</p>
        </Sect>
      )}
      {!onlyOwner && (
        <Sect title={`Leave ${ws.business.name}`}>
          <p>You won’t be able to open it any more. Your account stays, and what you’ve done stays in their record.</p>
          <div className="row"><AskFirst look="plain" small label="Leave" title={`Leave ${ws.business.name}?`} confirm="Leave" work={async () => { await api('DELETE', `/b/${ws.business.id}/members/${me.user.id}`); location.assign('/app'); await new Promise(() => {}); }}><p>To come back, somebody would have to invite you again.</p></AskFirst></div>
        </Sect>
      )}
      <DeleteAccount />
    </Page>
  );
}

const useSecurity = () => useQuery({ queryKey: ['security'], queryFn: () => get<Security>('/me/security'), refetchOnMount: 'always' });

/** Also used in the staff console, where nobody gets in without a passkey. */
export function SignInSettings() {
  const me = useMe().data;
  const { data } = useSecurity();
  const client = useQueryClient();
  const again = () => Promise.all([['security'], ['me'], ['workspace']].map((queryKey) => client.invalidateQueries({ queryKey })));
  const [codes, setCodes] = useState<string[]>([]);
  const made = useRef<string[]>([]);
  if (!me || !data) return <Loading />;
  const { passkeys, sessions, recoveryCodesLeft: left, passkeyOnly } = data;
  const newCodes = async (path: string, body?: unknown) => { made.current = (await post<{ codes: string[] }>(`/me/security${path}`, body)).codes; await again(); };
  const show = () => setCodes(made.current);
  return (
    <>
      <Sect title="Your details">
        <Facts items={[
          ['Name', <span className="row" key="n">{me.user.name || <span className="quiet">Not given</span>}<DialogButton look="link" label={<>Change<span className="sr"> your name</span></>} title="Change your name">{(close) => <NameForm me={me} close={async () => { await again(); close(); }} />}</DialogButton></span>],
          ['Email address', <span className="row" key="e">{me.user.email}<DialogButton look="link" label={<>Change<span className="sr"> your email address</span></>} title="Change your email address">{(close) => <EmailForm close={async () => { await again(); close(); }} />}</DialogButton></span>],
        ]} />
      </Sect>

      <Sect title="Passkeys" note="Your fingerprint, face or device PIN, in place of a code.">
        {passkeys.length ? (
          <ul className="lines">{passkeys.map((k) => (
            <li key={k.id}>
              <span className="grow"><strong>{k.name}</strong><span className="under">Added {formatDay(k.createdAt, 'short')}{k.lastUsedAt && <>, last used {formatDay(k.lastUsedAt, 'short')}</>}. {k.synced ? 'Backed up by the password manager or account that holds it.' : 'Only on this one device.'}</span></span>
              <AskFirst label={<>Remove<span className="sr"> {k.name}</span></>} title={`Remove ${k.name}?`} confirm="Remove it" done="Passkey removed" work={async () => { await api('DELETE', `/me/security/passkeys/${encodeURIComponent(k.id)}`); await again(); }}><p>It won’t sign you in any more. You may also want to delete it from the phone, computer or password manager that holds it.</p></AskFirst>
            </li>
          ))}</ul>
        ) : <p>You sign in with a code we email you, so anyone who can read your email could sign in too. A passkey closes that gap, and it can’t be tricked out of you by a fake page.</p>}
        {passkeysWork()
          ? <div className="row"><DialogButton look={passkeys.length ? 'plain' : 'main'} small={passkeys.length > 0} label={passkeys.length ? 'Add another passkey' : 'Add a passkey'} title="Add a passkey">{(close) => <PasskeyForm close={async () => { await again(); close(); }} cancel={close} />}</DialogButton></div>
          : <p className="note">This browser can’t use passkeys. Try an up-to-date Chrome, Safari, Edge or Firefox.</p>}
        {passkeys.length === 1 && <p className="quiet">Add a second one on another device if you can, so losing one doesn’t lock you out.</p>}
      </Sect>

      <Sect title="Passkeys only" note="The strongest way to protect this account.">
        {codes.length > 0 && <NewCodes key={codes[0]} codes={codes} email={me.user.email} done={() => setCodes([])} />}
        {passkeyOnly ? (
          <>
            <StatusLabel tone="good">On. Emailed codes don’t work for your account.</StatusLabel>
            <p className={left < 4 ? 'note is-warning' : undefined}>You have {plural(left, 'recovery code')} left. They’re the only way back in if you lose every passkey.</p>
            <div className="row">
              <AskFirst look="plain" small safe label="Make new recovery codes" title="Make new recovery codes?" confirm="Make new codes" work={() => newCodes('/recovery-codes')} after={show}><p>Any codes you’ve saved before will stop working.</p></AskFirst>
              <AskFirst label="Allow emailed codes again" title="Allow emailed codes again?" confirm="Allow emailed codes" done="Emailed codes work again" work={() => newCodes('/passkey-only', { on: false })} after={show}><p>Anyone who can read your email would be able to sign in as you. Your passkeys will still work. Your recovery codes won’t, because you’d no longer need them.</p></AskFirst>
            </div>
          </>
        ) : (
          <>
            <p>Stop accepting emailed codes, so that someone who gets into your email still can’t get in here. We’ll give you ten recovery codes in case you lose your passkeys.</p>
            {passkeys.length
              ? <div className="row"><AskFirst look="plain" small safe label="Accept only passkeys" title="Accept only passkeys?" confirm="Yes, only passkeys" work={() => newCodes('/passkey-only', { on: true })} after={show}><p>Emailed codes will stop working straight away, and you’ll be signed out everywhere except here. Next we’ll show you ten recovery codes, once, so have somewhere ready to keep them.</p>{passkeys.length === 1 && <p>You have one passkey. If it’s only on one device, consider adding a second one first.</p>}</AskFirst></div>
              : <p className="quiet">Add a passkey first.</p>}
          </>
        )}
      </Sect>

      <Sect title="Where you’re signed in" note="We sign you out after a week without use, or 30 days at most.">
        <ul className="lines">{[...sessions].sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt.localeCompare(a.lastSeenAt)).map((s) => (
          <li key={s.id}>
            <span className="grow"><strong>{s.device || 'Unknown device'}</strong>{s.current && ' (this one)'}<span className="under">Signed in {formatDay(s.createdAt, 'short')} {HOW[s.method]}. {s.current ? 'In use now.' : <>Last used <When at={s.lastSeenAt} />.</>}</span></span>
            {!s.current && <ActButton look="link" label={`Sign out ${s.device || 'this device'}`} done="Signed out" work={async () => { await api('DELETE', `/me/security/sessions/${s.id}`); await again(); }}>Sign out</ActButton>}
          </li>
        ))}</ul>
        {sessions.length > 1 && <div className="row"><ActButton look="plain" small done="Signed out everywhere else" work={async () => { await post('/me/security/sessions/end-others'); await again(); }}>Sign out everywhere else</ActButton></div>}
      </Sect>
    </>
  );
}

/* ---------- Forms ---------- */

const nameInput = z.object({ name: personName });
function NameForm({ me, close }: { me: Me; close: () => Promise<void> }) {
  const form = useForm(nameInput, { name: me.user.name }, async (v) => { await api('PATCH', '/me', v); await close(); }, 'Saved');
  return <FormBox form={form} button="Save"><TextField form={form} name="name" label="Your name" autoComplete="name" hint="Your team sees this next to the things you do." /></FormBox>;
}

function EmailForm({ close }: { close: () => Promise<void> }) {
  const [sentTo, setSentTo] = useState('');
  const send = (to: string) => post('/me/security/email', { email: to });
  const form = useForm(z.object({ email }), { email: '' }, async (v) => { await send(v.email); setSentTo(v.email); });
  if (sentTo) return <CodeForm sentTo={sentTo} button="Change my email address" again={() => send(sentTo)} check={async (code) => { await post('/me/security/email/verify', { code }, { mayContainCodes: true }); await close(); }} />;
  return (
    <FormBox form={form} button="Send a code there" working="Sending">
      <p>We’ll send a code to the new address, to make sure it’s yours. Nothing changes until you’ve entered it.</p>
      <TextField form={form} name="email" label="New email address" type="email" autoComplete="email" />
    </FormBox>
  );
}

const keyInput = z.object({ name: z.string().trim().max(60) });
function PasskeyForm({ close, cancel }: { close: () => Promise<void>; cancel: () => void }) {
  const form = useForm(keyInput, { name: '' }, async (v) => { await addPasskey(v.name); await close(); }, 'Passkey added');
  return (
    <FormBox form={form} button="Continue" working="Waiting for your device" cancel={cancel}>
      <p>Your phone, computer or password manager will ask where to save it. We only ever get the public half, which is no use to anyone who steals it.</p>
      <TextField form={form} name="name" label="What should we call it? (optional)" hint="Something you’ll recognise, such as “Work laptop”." />
    </FormBox>
  );
}

/** Shown once. It stays on the page, not in a dialog, so it can't be closed by accident. */
function NewCodes({ codes, email: address, done }: { codes: string[]; email: string; done: () => void }) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  const text = [`${brand.name} recovery codes for ${address}`, `Made on ${formatDay(dayOf())}. Each one works once.`, '', ...codes, ''].join('\r\n');
  return (
    <div className="note is-warning stack">
      <h3 ref={head} tabIndex={-1}>Save these ten codes now</h3>
      <p>We can’t show them again. Each one signs you in once. Keep them on paper, or in a password manager you can open from another device, not only on the phone or laptop you’d be locked out of.</p>
      <ol className="codes">{codes.map((c) => <li key={c}>{c}</li>)}</ol>
      <div className="row">
        <Button small onClick={() => saveFile(text, 'recovery-codes.txt', 'text/plain')}>Download them</Button>
        <ActButton small look="plain" work={() => navigator.clipboard.writeText(text)} done="Copied">Copy them</ActButton>
        <Button look="link" onClick={done}>I’ve saved them</Button>
      </div>
    </div>
  );
}

export function DeleteAccount() {
  const me = useMe().data;
  if (!me) return null;
  return (
    <Sect title="Delete your account">
      <p>This removes your sign-in, your passkeys and your place in every team. It doesn’t delete a business, and each business’s record still shows your name beside what you did there. If you’re a business’s only owner, make somebody else an owner or delete the business first.</p>
      <div className="row"><DialogButton small label="Delete my account" title="Delete your account?">{(close) => <DeleteMe address={me.user.email} close={close} />}</DialogButton></div>
    </Sect>
  );
}
function DeleteMe({ address, close }: { address: string; close: () => void }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const right = z.object({ email: z.string().trim().toLowerCase().refine((x) => x === address, 'Type your own email address.') });
  const form = useForm(right, { email: '' }, async (v) => { await api('DELETE', '/me', v); client.clear(); void navigate('/app/sign-in', { replace: true }); }, 'Your account has been deleted');
  return (
    <FormBox form={form} button="Delete my account" look="danger" working="Deleting" cancel={close}>
      <p>This can’t be undone.</p>
      <TextField form={form} name="email" type="email" label={<>Type <strong>{address}</strong> to confirm</>} />
    </FormBox>
  );
}
