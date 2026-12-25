import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import type { StaffRole } from '../../shared/model.ts';
import { api, ApiError, asProblem, get, type Method } from '../api.ts';
import { ActButton } from '../parts/act.tsx';
import { Chrome, type NavItem } from '../parts/chrome.tsx';
import { CantLoad, Empty, Go, Loading, NotThere, Page, Sect } from '../parts/page.tsx';
import { signWithPasskey } from '../passkeys.ts';
import { DeleteAccount, SignInSettings } from '../screens/you.tsx';
import { type Me, signInPath, useMe } from '../session.tsx';
import { type Job, nextStep } from './words.ts';

type Summary = { role: StaffRole; enquiries: number; invoices: number; incidents: number };

type Desk = {
  me: Me;
  /** What this person's job lets them do. The server decides; this only keeps buttons that would be refused off the screen. */
  can: { review: boolean; support: boolean; admin: boolean };
  /** Makes a change, then brings everything on our side up to date, even when the change was refused because something had moved on. */
  change: <T = unknown>(method: Method, path: string, body?: unknown) => Promise<T>;
};
const DeskContext = createContext<Desk | null>(null);
export function useDesk(): Desk {
  const value = useContext(DeskContext);
  if (!value) throw new Error('This screen only works inside the staff console.');
  return value;
}

/** Loads one thing from our side and shows it, or says why it can't. */
export function Load<T>({ path, children }: { path: string; children: (data: T) => ReactNode }) {
  const { data, error, refetch } = useQuery({ queryKey: ['staff', path], queryFn: () => get<T>(`/staff${path}`), refetchOnMount: 'always' });
  if (data) return children(data);
  if (!error) return <Loading />;
  return error instanceof ApiError && error.status === 404 ? <Gone /> : <CantLoad error={error} retry={refetch} />;
}
export const Gone = () => <Page title="We can’t find that"><Empty title="It isn’t here any more" action={<Go to="/app/staff">Go to the work queue</Go>}>It may have been deleted, or the customer may have closed their account.</Empty></Page>;

export function StaffConsole() {
  const me = useMe();
  const at = useLocation();
  const client = useQueryClient();
  // While somebody is still setting up their own sign-in, coming back to this tab must not replace the page: their recovery codes may be on it.
  const gate = useQuery({ queryKey: ['staff', 'summary'], queryFn: () => get<Summary>('/staff'), enabled: Boolean(me.data?.staffRole), refetchOnWindowFocus: (q) => q.state.status === 'success' });
  const role = gate.data?.role;
  const desk = useMemo<Desk | null>(() => (me.data && role ? {
    me: me.data,
    can: { review: role === 'admin' || role === 'reviewer', support: role === 'admin' || role === 'support', admin: role === 'admin' },
    change: async (method, path, body) => { try { return await api(method, `/staff${path}`, body); } finally { await client.invalidateQueries({ queryKey: ['staff'] }); } },
  } : null), [me.data, role, client]);

  if (me.error) return me.error instanceof ApiError && me.error.code === 'signed_out' ? <Navigate to={signInPath(at)} replace /> : <CantLoad error={me.error} retry={me.refetch} />;
  if (!me.data) return <Loading />;
  // Anyone else gets the answer they'd get for a page that doesn't exist.
  if (!me.data.staffRole) return <NotThere />;
  if (gate.error && !gate.data) {
    const { code } = asProblem(gate.error);
    return code.startsWith('staff_') ? <SecureYourself code={code} open={gate.refetch} /> : <CantLoad error={gate.error} retry={gate.refetch} />;
  }
  if (!desk || !gate.data) return <Loading />;
  return <DeskContext value={desk}><Frame summary={gate.data} /></DeskContext>;
}

/** People who work here can be customers too, starting with the founder. */
const yourOwn = (me: Me): NavItem => (me.businesses.length ? ['/app', 'Your own business'] : ['/app/start', 'Add your own business']);

function Frame({ summary }: { summary: Summary }) {
  const { me, can } = useDesk();
  const jobs = useQuery({ queryKey: ['staff', '/requests'], queryFn: () => get<{ requests: Job[] }>('/staff/requests') });
  const ours = jobs.data?.requests.filter((j) => nextStep(j).turn === 'us').length;
  const front: NavItem[] = can.support ? [['/app/staff/customers', 'Customers'], ['/app/staff/enquiries', 'Enquiries', summary.enquiries, 'new'], ['/app/staff/orders', 'Orders', summary.invoices, 'invoices waiting for payment']] : [];
  const admin: NavItem[] = can.admin ? [['/app/staff/incidents', 'Security incidents', summary.incidents, 'not resolved'], ['/app/staff/record', 'Who did what'], ['/app/staff/team', 'Staff access']] : [];
  return (
    <Chrome name="Staff console" home="/app/staff" you={me.user.name}
      groups={[{ items: [['/app/staff/requests', 'Work', ours, 'waiting for us']] }, { items: front }, { items: admin }, { items: [['/app/staff/sign-in', 'Your sign-in'], yourOwn(me)] }]}>
      <Outlet />
    </Chrome>
  );
}

export function YourSignIn() {
  return <Page title="Your sign-in" intro={<p>Staff pages only open for somebody who signed in with a passkey and has emailed codes switched off.</p>}><SignInSettings /><DeleteAccount /></Page>;
}

/** Staff can see customers' requests, so nobody gets in on the strength of an emailed code. */
function SecureYourself({ code, open }: { code: string; open: () => Promise<unknown> }) {
  const me = useMe().data!;
  const ready = me.user.name && me.user.passkeyOnly && me.user.passkeys > 0;
  const enter = async () => { if (code === 'staff_passkey') await signWithPasskey('/auth/passkey'); await open(); };
  return (
    <Chrome name="Staff console" home="/app/staff" you={me.user.name || me.user.email} groups={[{ items: [yourOwn(me)] }]}>
      <Page title="Protect your own sign-in first" intro={<p>Staff pages hold things customers have told us in confidence. They only open for somebody who signed in with a passkey and has emailed codes switched off.</p>}>
        <Sect title="How to get in">
          <ol className="steps"><li><p>Add your name. Customers see it on your messages.</p></li><li><p>Add a passkey. Two are better, on different devices.</p></li><li><p>Choose “Accept only passkeys”, and save your recovery codes.</p></li><li><p>Open the staff console with your passkey.</p></li></ol>
          <div className="row">{ready ? <ActButton work={enter}>Open the staff console</ActButton> : <p className="quiet">The button to open the console appears here when that’s done.</p>}</div>
        </Sect>
        <SignInSettings />
      </Page>
    </Chrome>
  );
}
