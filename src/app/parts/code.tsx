import { useEffect, useState } from 'react';
import { z } from 'zod';
import { hooks, post } from '../api.ts';
import { passkeysWork, signWithPasskey } from '../passkeys.ts';
import { useMe } from '../session.tsx';
import { ActButton, Button, Problem, useAct } from './act.tsx';
import { Dialog } from './dialog.tsx';
import { FormBox, TextField, useForm } from './form.tsx';

const codeInput = z.object({ code: z.string().refine((s) => s.replace(/\D/g, '').length === 8, 'Enter the 8 digits from the email.') });

/** The emailed code. It only works in the browser that asked for it. */
export function CodeForm({ sentTo, check, again, button }: { sentTo: string; check: (code: string) => Promise<unknown>; again: () => Promise<unknown>; button: string }) {
  const form = useForm(codeInput, { code: '' }, ({ code }) => check(code), undefined, true);
  return (
    <div className="stack">
      <p>We’ve sent a code to <strong>{sentTo}</strong>. It lasts 10 minutes and works once, in this browser.</p>
      <FormBox form={form} button={button} extra={<ActButton look="link" work={again} done="We’ve sent another code">Send another code</ActButton>}>
        <TextField form={form} name="code" label="8-digit code" inputMode="numeric" autoComplete="one-time-code" short />
      </FormBox>
      <p className="quiet">Nothing there? Look in your junk folder. We’ll never phone or message you to ask for this code.</p>
    </div>
  );
}

/** Before anything that could hand over an account or lose data, we ask people to prove it is still them. */
export function ConfirmIdentity() {
  const [answer, setAnswer] = useState<((ok: boolean) => void) | null>(null);
  useEffect(() => {
    hooks.confirmIdentity = () => new Promise((resolve) => setAnswer(() => resolve));
    return () => { hooks.confirmIdentity = async () => false; };
  }, []);
  if (!answer) return null;
  const finish = (ok: boolean) => { answer(ok); setAnswer(null); };
  return <Dialog title="Confirm it’s you" onClose={() => finish(false)}><Ways done={() => finish(true)} /></Dialog>;
}

function Ways({ done }: { done: () => void }) {
  const me = useMe().data;
  const [sent, setSent] = useState(false);
  const { act, busy, problem } = useAct();
  if (!me) return null;
  const { passkeys, passkeyOnly, email } = me.user;
  const send = () => post('/me/security/confirm/code');
  if (sent) return <CodeForm sentTo={email} button="Confirm" again={send} check={async (code) => { await post('/me/security/confirm/code/verify', { code }, { mayContainCodes: true }); done(); }} />;
  return (
    <div className="stack">
      <p>We ask again before anything that could hand over your account, cost money or lose data. It lasts 15 minutes.</p>
      <Problem error={problem} />
      <div className="row">
        {passkeys > 0 && passkeysWork() && <Button busy={busy} onClick={async () => { if (await act(() => signWithPasskey('/me/security/confirm/passkey'))) done(); }}>Use a passkey</Button>}
        {!passkeyOnly && <Button look={passkeys > 0 ? 'plain' : 'main'} busy={busy} onClick={async () => { if (await act(send)) setSent(true); }}>Email me a code</Button>}
      </div>
    </div>
  );
}
