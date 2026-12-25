import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { ContextFields } from '../../check/context.tsx';
import { EMPTY_CONTEXT } from '../../shared/assessment/types.ts';
import { plural } from '../../shared/dates.ts';
import { businessInput } from '../../shared/model.ts';
import { forget, readSaved } from '../../ui/saved-check.ts';
import { ApiError, post } from '../api.ts';
import { CheckField, FormBox, TextField, useForm } from '../parts/form.tsx';
import { CantLoad, Loading, Page } from '../parts/page.tsx';
import { emptyBoard, type Me, openNext, queries, useMe } from '../session.tsx';
import { signInPath } from '../shell.tsx';

/** Setting up a business. Also where someone with an account comes to add another one. */
export function Start() {
  const me = useMe();
  const at = useLocation();
  if (me.isPending) return <Loading />;
  if (me.error) return me.error instanceof ApiError && me.error.code === 'signed_out' ? <Navigate to={signInPath(at)} replace /> : <CantLoad error={me.error} retry={me.refetch} />;
  return <NewBusiness me={me.data} />;
}

const startInput = businessInput.extend({ yourName: z.string().trim().min(1, 'Enter your name.').max(80), bring: z.boolean(), emailReminders: z.boolean() });

function NewBusiness({ me }: { me: Me }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [saved] = useState(readSaved);
  const answered = Object.keys(saved.answers).length;
  const plan = params.get('plan');

  const form = useForm(startInput, { name: '', yourName: me.user.name, context: saved.context ?? EMPTY_CONTEXT, bring: answered > 0, emailReminders: false }, async ({ bring, ...input }) => {
    const { id } = await post<{ id: string }>('/businesses', { ...input, answers: bring ? saved.answers : {} });
    if (bring) forget();
    openNext(id);
    emptyBoard(id);
    await queries.invalidateQueries({ queryKey: ['me'] });
    void navigate(plan === 'essentials' || plan === 'secure' ? `/app/settings/billing?choose=${plan}` : '/app/accounts/add?first=yes', { replace: true });
  });
  return (
    <Page title="Set up your business" intro={<p>This decides what we ask you about. You can change any of it later.</p>}>
      <FormBox form={form} button="Continue" cancel={me.businesses.length ? () => void navigate('/app') : undefined}>
        <TextField form={form} name="yourName" label="Your name" autoComplete="name" />
        <TextField form={form} name="name" label="Business name" hint="The name you trade under. A working title is fine." autoComplete="organization" />
        <ContextFields value={form.values.context} onChange={(c) => form.set('context', c)} />
        {answered > 0 && <CheckField form={form} name="bring" label={`Bring across my ${plural(answered, 'answer')} from the free check`} hint="They’re only in this browser at the moment. We’ll save them to your account and clear them from here." />}
        <CheckField form={form} name="emailReminders" label="Email me when a date is coming up" hint="Renewals, reviews and people’s last days. The email won’t say what it’s about, only that you should sign in." />
      </FormBox>
    </Page>
  );
}
