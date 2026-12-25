import { useQuery } from '@tanstack/react-query';
import { Fragment, type ReactNode } from 'react';
import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import type { Workspace } from '../shared/model.ts';
import { waitingForYou } from '../shared/overview.ts';
import { HIGH } from '../shared/levels.ts';
import { openTasks } from '../shared/tasks.ts';
import { Icon } from '../ui/icons.tsx';
import { ApiError, get } from './api.ts';
import { Announcer } from './parts/act.tsx';
import { Chrome, type NavGroup, type NavItem } from './parts/chrome.tsx';
import { ConfirmIdentity } from './parts/code.tsx';
import { CantLoad, Loading } from './parts/page.tsx';
import { InsideProvider, type Me, signInPath, useBusiness, useInside, useMe } from './session.tsx';

/** Around every page: scrolling, short messages, and the "confirm it's you" dialog. */
export function Root() {
  return <><Outlet /><ScrollRestoration /><Announcer /><ConfirmIdentity /></>;
}

/** About a person and not a business, so somebody without one can open them. */
const FOR_ANYBODY = /^\/app\/(personal|settings\/sign-in)\/?$/;

/** Signed-in pages. Works out who is here and what they may see before showing anything. */
export function Inside() {
  const me = useMe();
  const at = useLocation();
  if (me.isPending) return <Loading what="Opening your account" />;
  if (me.error) return me.error instanceof ApiError && me.error.code === 'signed_out' ? <Navigate to={signInPath(at)} replace /> : <CantLoad error={me.error} retry={me.refetch} />;
  if (me.data.businesses.length) return <OneBusiness me={me.data} />;
  if (FOR_ANYBODY.test(at.pathname)) return <OnYourOwn me={me.data} />;
  return <Navigate to={me.data.staffRole ? '/app/staff' : '/app/start'} replace />;
}

const yours = (me: Me): NavItem => ['/app/personal', 'Personal check', me.leaks, 'to sort out'];

/** For somebody who's only here for themselves. */
function OnYourOwn({ me }: { me: Me }) {
  const you = me.user.name || me.user.email;
  return (
    <Chrome name="Your account" home="/app/personal" you={you}
      groups={[{ items: [yours(me)] }, { items: [me.staffRole ? ['/app/staff', 'Staff console'] : ['/app/start', 'Set up a business'], ['/app/settings/sign-in', 'You and signing in']] }]}><Outlet /></Chrome>
  );
}

function OneBusiness({ me }: { me: Me }) {
  const { business, choose } = useBusiness(me);
  const bid = business!.id;
  const { data, error, refetch } = useQuery({ queryKey: ['workspace', bid], queryFn: () => get<Workspace>(`/b/${bid}/workspace`) });
  if (error && !data) return <CantLoad error={error} retry={refetch} />;
  if (!data) return <Loading what="Opening your account" />;
  return <InsideProvider ws={data} me={me} switchTo={choose}><Frame><Screen /></Frame></InsideProvider>;
}

/** Somebody invited only to help sees their own tasks, not the rest of the business. The server sends them nothing else. */
const FOR_HELPERS = /^\/app\/(plan|plan\/finished|help\/findings\/\w+|notifications|personal|settings|settings\/sign-in)\/?$/;
function Screen() {
  const { can } = useInside();
  const { pathname } = useLocation();
  return can.read || FOR_HELPERS.test(pathname) ? <Outlet /> : <Navigate to="/app/plan" replace />;
}

function Frame({ children }: { children: ReactNode }) {
  const { ws, me, can, switchTo } = useInside();
  const bid = ws.business.id;
  const { data } = useQuery({ queryKey: ['notifications', bid], queryFn: () => get<{ notifications: { readAt: string | null }[] }>(`/b/${bid}/notifications`), staleTime: 60_000 });
  const unread = data?.notifications.filter((n) => !n.readAt).length ?? 0;
  const open = openTasks(ws);
  const news: NavItem = ['/app/notifications', 'Notifications', unread, 'unread'];
  const last: NavItem[] = [['/app/settings', 'Settings'], ...(me.staffRole ? [['/app/staff', 'Staff console'] as const] : [])];
  // What needs doing, what we look at for them, what they've written down, and where to get help. The number beside the plan is the one its page opens with.
  const groups: NavGroup[] = can.read ? [
    { title: 'Today', items: [['/app', 'Overview'], ['/app/plan', 'Action plan', open.filter((t) => t.priority >= HIGH).length, 'urgent or high'], news] },
    { title: 'Checks', items: [['/app/websites', 'Websites'], yours(me)] },
    { title: 'Records', items: [['/app/accounts', 'Accounts and services'], ['/app/protection', 'Account protection'], ['/app/credentials', 'Credentials'], ['/app/people', 'People and access'], ['/app/approvals', 'Approvals', waitingForYou(ws).count, 'waiting for you'], ['/app/recovery', 'Recovery']] },
    { title: 'Help and reports', items: [['/app/help', 'Professional help'], ['/app/assistant', 'Assistant'], ['/app/reports', 'Reports']] },
    { items: last },
  ] : [{ items: [['/app/plan', 'Your tasks', open.length, 'to do'], news] }, { items: [yours(me), ...last] }];
  return (
    <Chrome name={ws.business.name} home="/app" you={me.user.name || me.user.email}
      groups={groups}
      bell={<Link className="icon-button" to="/app/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}><Icon name="bell" size={22} />{unread > 0 && <span className="dot" />}</Link>}
      switcher={me.businesses.length > 1 && <label className="switch"><span className="sr">Business</span><select value={bid} onChange={(e) => switchTo(e.target.value)}>{me.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}>
      {/* Switching to another business starts its page afresh, so nothing half-typed is carried across. */}
      <Fragment key={bid}>{children}</Fragment>
    </Chrome>
  );
}
