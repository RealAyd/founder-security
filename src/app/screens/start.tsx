import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { ContextFields } from '../../check/context.tsx';
import { EMPTY_CONTEXT } from '../../shared/assessment/types.ts';
import { plural } from '../../shared/dates.ts';
import { businessInput } from '../../shared/model.ts';
import { forget, readSaved } from '../../ui/saved-check.ts';
import { readWebsite, type SavedWebsite } from '../../ui/saved-website.ts';
import { ApiError, post } from '../api.ts';
import { CheckField, FormBox, TextField, useForm } from '../parts/form.tsx';
import { CantLoad, Loading, Page } from '../parts/page.tsx';
import { bringWebsite } from '../parts/websites.tsx';
import { emptyBoard, type Me, openNext, queries, signInPath, useMe } from '../session.tsx';

/** Setting up a business. Also where someone with an account comes to add another one. */
export function Start() {
  const me = useMe();
  const at = useLocation();
  if (me.isPending) return <Loading />;
  if (me.error) return me.error instanceof ApiError && me.error.code === 'signed_out' ? <Navigate to={signInPath(at)} replace /> : <CantLoad error={me.error} retry={me.refetch} />;
  return <NewBusiness me={me.data} />;
}

const startInput = businessInput.extend({ yourName: z.string().trim().min(1, 'Enter your name.').max(80), bring: z.boolean(), watch: z.boolean(), emailReminders: z.boolean() });

/** The business is there whatever happens to this. If it can't be added now, it's offered again on the page for websites. */
async function addWebsite(business: string, site: SavedWebsite): Promise<string> {
  try {
    return `/app/websites/${await bringWebsite(site, async (path, body, options) => (await post<{ id: string }>(`/b/${business}${path}`, body, options)).id)}`;
  } catch { return '/app/websites'; }
}

function NewBusiness({ me }: { me: Me }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [saved] = useState(readSaved);
  const answered = Object.keys(saved.answers).length;
  const [site] = useState(readWebsite);
  const plan = params.get('plan');

  // Somebody who came to have their website watched has already said they want to be told, so that box starts ticked.
  const form = useForm(startInput, { name: '', yourName: me.user.name, context: saved.context ?? EMPTY_CONTEXT, bring: answered > 0, watch: site !== null, emailReminders: site !== null }, async ({ bring, watch, ...input }) => {
    const { id } = await post<{ id: string }>('/businesses', { ...input, answers: bring ? saved.answers : {} });
    if (bring) forget();
    openNext(id);
    emptyBoard(id);
    const at = watch && site ? await addWebsite(id, site) : '';
    await queries.invalidateQueries({ queryKey: ['me'] });
    void navigate(plan === 'essentials' || plan === 'secure' ? `/app/settings/billing?choose=${plan}` : at || '/app/accounts/add?first=yes', { replace: true });
  });
  return (
    <Page title="Set up your business" intro={<><p>This decides what we ask you about. You can change any of it later.</p>{!me.businesses.length && <p>Only here for the personal check? <Link to="/app/personal">Go straight to it</Link>. It doesn’t need a business.</p>}</>}>
      <FormBox form={form} button="Continue" cancel={me.businesses.length ? () => void navigate('/app') : undefined}>
        <TextField form={form} name="yourName" label="Your name" autoComplete="name" />
        <TextField form={form} name="name" label="Business name" hint="The name you trade under. A working title is fine." autoComplete="organization" />
        <ContextFields value={form.values.context} onChange={(c) => form.set('context', c)} />
        {answered > 0 && <CheckField form={form} name="bring" label={`Bring across my ${plural(answered, 'answer')} from the free check`} hint="They’re only in this browser at the moment. We’ll save them to your account and clear them from here." />}
        {site && <CheckField form={form} name="watch" label={`Look at ${site.host} every day`} hint="You’ve checked it in this browser. We’ll look at it again now, keep what we find in your account, and clear it from here." />}
        <CheckField form={form} name="emailReminders" label="Email me when something needs attention" hint="Something serious on your website, or a date that’s coming up. The email won’t say what it’s about, only that you should sign in." />
      </FormBox>
    </Page>
  );
}
