import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { email, personName, ROLES, type Role } from '../../shared/model.ts';
import { api, ApiError, post } from '../api.ts';
import { ActButton, Button, Problem, useAct } from '../parts/act.tsx';
import { CodeForm } from '../parts/code.tsx';
import { FormBox, TextField, useForm } from '../parts/form.tsx';
import { Go, Loading, Page } from '../parts/page.tsx';
import { passkeysWork, signWithPasskey } from '../passkeys.ts';
import { type Me, openNext, queries, useMe } from '../session.tsx';

/** Only ever goes to a page inside the app, whatever the address says. */
export const safeNext = (next: string | null) => (next && /^\/app(?:[/?]|$)/.test(next) ? next : '/app');

export function SignIn() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const me = useMe();
  const navigate = useNavigate();
  const joining = next.startsWith('/app/start');
  if (me.data) return <Navigate to={next} replace />;
  return (
    <Page title={joining ? 'Create your free account' : 'Sign in'} intro={<p>{joining ? 'All we need is an email address. If you already have an account, this signs you in.' : 'New here? Use the same box, and we’ll make your account.'}</p>}>
      <SignInForm done={async () => { await queries.invalidateQueries({ queryKey: ['me'] }); void navigate(next, { replace: true }); }} />
    </Page>
  );
}

const emailInput = z.object({ email });
const recoveryInput = z.object({ email, code: z.string().trim().min(8, 'Enter one of your recovery codes.') });

export function SignInForm({ done, hint }: { done: () => Promise<unknown>; hint?: string }) {
  const [at, setAt] = useState<'email' | 'code' | 'recovery'>('email');
  const form = useForm(emailInput, { email: '' }, async (v) => { await post('/auth/code', v); setAt('code'); });
  const recovery = useForm(recoveryInput, { email: '', code: '' }, async (v) => { await post('/auth/recovery', v, { mayContainCodes: true }); await done(); }, undefined, true);
  const { act, busy, problem } = useAct();
  const address = form.values.email.trim().toLowerCase();

  if (at === 'code') {
    return (
      <div className="stack">
        <CodeForm sentTo={address} button="Sign in" again={() => post('/auth/code', { email: address })} check={async (code) => { await post('/auth/code/verify', { code }, { mayContainCodes: true }); await done(); }} />
        <p><Button look="link" onClick={() => setAt('email')}>Use a different email address</Button></p>
      </div>
    );
  }
  if (at === 'recovery') {
    return (
      <div className="stack">
        <p>Use this if your account only accepts passkeys and you’ve lost them. Each code works once.</p>
        <FormBox form={recovery} button="Sign in" cancel={() => setAt('email')}>
          <TextField form={recovery} name="email" label="Email address" type="email" autoComplete="username" />
          <TextField form={recovery} name="code" label="Recovery code" />
        </FormBox>
        <p className="quiet">Email codes still on? You don’t need a recovery code. Go back and use your email address.</p>
      </div>
    );
  }
  return (
    <div className="stack is-roomy">
      <FormBox form={form} button="Email me a code">
        <TextField form={form} name="email" label="Email address" type="email" autoComplete="username" hint={hint} />
      </FormBox>
      {passkeysWork() && (
        <div className="stack or">
          <h2>Already have a passkey?</h2>
          <p>It’s quicker, and it can’t be tricked out of you by a fake page.</p>
          <Problem error={problem} />
          <div className="row"><Button look="plain" busy={busy} onClick={() => void act(async () => { await signWithPasskey('/auth/passkey'); await done(); })}>Use a passkey</Button></div>
        </div>
      )}
      <p><Button look="link" onClick={() => setAt('recovery')}>I’ve lost my passkey</Button></p>
    </div>
  );
}

/* ---------- Joining somebody else's business ---------- */

type Look = { business: string; role: Role; sentTo: string };

export function Invitation() {
  const { hash } = useLocation();
  // The invitation is after the # in the address, which browsers never send to a server.
  const [token] = useState(hash.slice(1));
  const me = useMe();
  const look = useQuery({ queryKey: ['invitation', token], queryFn: () => post<Look>('/invitations/look', { token }, { mayContainCodes: true }), retry: false, enabled: Boolean(token) });

  if (!token || look.error) {
    return (
      <Page title="This invitation doesn’t work" intro={<p>{look.error?.message ?? 'The link looks incomplete. Open it again from the email, or ask for a new one.'}</p>}>
        <div className="row"><Go to="/app">Go to your account</Go></div>
      </Page>
    );
  }
  if (look.isPending || me.isPending) return <Loading what="Reading your invitation" />;
  const { business, role, sentTo } = look.data;
  const signedOut = me.error instanceof ApiError && me.error.code === 'signed_out';
  return (
    <Page title="You’ve been invited" intro={<p><strong>{business}</strong> would like your help keeping the business secure.</p>}>
      <dl className="pairs">
        <div><dt>Your role</dt><dd>{ROLES[role].label}</dd></div>
        <div><dt>You’ll be able to</dt><dd>{ROLES[role].can}</dd></div>
        <div><dt>Sent to</dt><dd>{sentTo}</dd></div>
      </dl>
      {signedOut ? <SignInForm hint="Use the address the invitation was sent to." done={async () => { await me.refetch(); }} /> : me.data && <Accept key={me.data.user.id} me={me.data} token={token} other={async () => { await post('/auth/sign-out'); queries.removeQueries({ queryKey: ['me'] }); await me.refetch(); }} />}
    </Page>
  );
}

function Accept({ me, token, other }: { me: Me; token: string; other: () => Promise<void> }) {
  const navigate = useNavigate();
  const form = useForm(z.object({ name: personName }), { name: me.user.name }, async ({ name }) => {
    if (name !== me.user.name) await api('PATCH', '/me', { name });
    const joined = await post<{ businessId: string }>('/invitations/accept', { token }, { mayContainCodes: true });
    openNext(joined.businessId);
    await queries.invalidateQueries();
    void navigate('/app', { replace: true });
  });
  return (
    <FormBox form={form} button="Accept the invitation" working="Joining" extra={<ActButton look="link" work={other}>Use another address</ActButton>}>
      <p>You’re signed in as <strong>{me.user.email}</strong>.</p>
      {!me.user.name && <TextField form={form} name="name" label="Your name" autoComplete="name" hint="So your new team can see who’s who." />}
    </FormBox>
  );
}
