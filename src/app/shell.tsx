import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { brand } from '../shared/brand.ts';
import type { Workspace } from '../shared/model.ts';
import { openTasks, URGENT } from '../shared/tasks.ts';
import { Icon, TagMark } from '../ui/icons.tsx';
import { ApiError, get, post } from './api.ts';
import { Announcer } from './parts/act.tsx';
import { ConfirmIdentity } from './parts/code.tsx';
import { CantLoad, Loading } from './parts/page.tsx';
import { InsideProvider, type Me, queries, useBusiness, useInside, useMe } from './session.tsx';

/** Around every page: scrolling, short messages, and the "confirm it's you" dialog. */
export function Root() {
  return <><Outlet /><ScrollRestoration /><Announcer /><ConfirmIdentity /></>;
}

export const signInPath = (at: { pathname: string; search: string }) => `/app/sign-in?next=${encodeURIComponent(at.pathname + at.search)}`;
export async function signOut() {
  await post('/auth/sign-out').catch(() => {});
  queries.clear();
  // A full load, so nothing about the business is left in the page's memory.
  location.assign('/app/sign-in');
}

/** Signed-in pages for one business. Works out who is here and what they may see before showing anything. */
export function Inside() {
  const me = useMe();
  const at = useLocation();
  if (me.isPending) return <Loading what="Opening your account" />;
  if (me.error) return me.error instanceof ApiError && me.error.code === 'signed_out' ? <Navigate to={signInPath(at)} replace /> : <CantLoad error={me.error} retry={me.refetch} />;
  if (!me.data.businesses.length) return <Navigate to={me.data.staffRole ? '/app/staff' : '/app/start'} replace />;
  return <OneBusiness me={me.data} />;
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
const FOR_HELPERS = /^\/app\/(plan|plan\/finished|help\/findings\/\w+|notifications|settings|settings\/sign-in)\/?$/;
function Screen() {
  const { can } = useInside();
  const { pathname } = useLocation();
  return can.read || FOR_HELPERS.test(pathname) ? <Outlet /> : <Navigate to="/app/plan" replace />;
}

type NavGroup = [to: string, label: string, count?: number][];

function useNav(): { groups: NavGroup[]; foot: NavGroup; unread: number } {
  const { ws, me, can } = useInside();
  const bid = ws.business.id;
  const { data } = useQuery({ queryKey: ['notifications', bid], queryFn: () => get<{ notifications: { readAt: string | null }[] }>(`/b/${bid}/notifications`), staleTime: 60_000 });
  const unread = data?.notifications.filter((n) => !n.readAt).length ?? 0;
  const open = openTasks(ws);
  const staff: NavGroup = me.staffRole ? [['/app/staff', 'Staff console']] : [];
  if (!can.read) return { unread, groups: [[['/app/plan', 'Your tasks', open.length]]], foot: [['/app/settings', 'Settings'], ...staff] };
  return {
    unread,
    groups: [
      [['/app', 'Overview'], ['/app/plan', 'Action plan', open.filter((t) => t.priority >= URGENT).length]],
      [['/app/accounts', 'Accounts and services'], ['/app/protection', 'Account protection'], ['/app/credentials', 'Credentials'], ['/app/people', 'People and access'], ['/app/recovery', 'Recovery']],
      [['/app/help', 'Professional help'], ['/app/reports', 'Reports'], ['/app/assistant', 'Assistant']],
    ],
    foot: [['/app/settings', 'Settings'], ...staff],
  };
}

const COUNTED: Record<string, string> = { '/app/plan': 'to do soon', '/app/notifications': 'unread' };
const Item = ({ to, label, count }: { to: string; label: string; count?: number }) => (
  <li><NavLink to={to} end={to === '/app'}><span>{label}</span>{count ? <span className="count">{count}<span className="sr"> {COUNTED[to]}</span></span> : null}</NavLink></li>
);

function Side() {
  const { ws, me, switchTo } = useInside();
  const { groups, foot, unread } = useNav();
  return (
    <>
      <Link className="side-brand" to="/app"><TagMark />{brand.name}</Link>
      {me.businesses.length > 1
        ? <label className="switch"><span className="sr">Business</span><select value={ws.business.id} onChange={(e) => switchTo(e.target.value)}>{me.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        : <p className="side-business">{ws.business.name}</p>}
      <nav className="side-nav" aria-label="Main">
        <ul><Item to="/app/notifications" label="Notifications" count={unread} /></ul>
        {groups.map((g) => <ul key={g[0]![0]}>{g.map(([to, label, count]) => <Item key={to} to={to} label={label} count={count} />)}</ul>)}
        <ul>{foot.map(([to, label]) => <Item key={to} to={to} label={label} />)}</ul>
      </nav>
      <p className="side-you"><span>{me.user.name || me.user.email}</span><button type="button" onClick={() => void signOut()}>Sign out</button></p>
    </>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { ws } = useInside();
  const { unread } = useNav();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname, ws.business.id]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); document.getElementById('menu-button')?.focus(); } };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  return (
    <div className={`app${open ? ' is-open' : ''}`}>
      <a className="skip" href="#main">Skip to the main content</a>
      <div className="top">
        <Link className="side-brand" to="/app" aria-label={`${brand.name}, overview`}><TagMark /></Link>
        <p className="side-business">{ws.business.name}</p>
        <Link className="icon-button" to="/app/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}><Icon name="bell" size={22} />{unread > 0 && <span className="dot" />}</Link>
        <button type="button" id="menu-button" className="icon-button" aria-expanded={open} aria-controls="side" onClick={() => setOpen(!open)}><Icon name={open ? 'cross' : 'menu'} size={22} /><span className="sr">Menu</span></button>
      </div>
      <div className="side" id="side"><Side /></div>
      <main id="main" className="main" tabIndex={-1} key={ws.business.id}>{children}</main>
    </div>
  );
}
