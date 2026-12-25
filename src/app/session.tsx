import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { RACK } from '../shared/catalogue/categories.ts';
import { dayOf } from '../shared/dates.ts';
import type { Role, StaffRole, Workspace } from '../shared/model.ts';
import type { KeyState } from '../shared/overview.ts';
import type { PlanId } from '../shared/plans.ts';
import { api, ApiError, get, type Method, type Options, post } from './api.ts';

export type Me = {
  user: { id: string; email: string; name: string; passkeyOnly: boolean; passkeys: number };
  businesses: { id: string; name: string; plan: PlanId; role: Role; emailReminders: boolean }[];
  staffRole: StaffRole | null;
  /** From their personal check, still to be sorted out. */
  leaks: number;
  features: { cards: boolean; assistant: boolean; leaks: boolean };
};

export const queries = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (count, error) => count < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500) } },
});

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => get<Me>('/me') });

/** Signing in brings people back to the page they were on. */
export const signInPath = (at: { pathname: string; search: string }) => `/app/sign-in?next=${encodeURIComponent(at.pathname + at.search)}`;
export async function signOut() {
  await post('/auth/sign-out').catch(() => {});
  queries.clear();
  // A full load, so nothing about the business is left in the page's memory.
  location.assign('/app/sign-in');
}

/* ---------- Which business is open ---------- */

const KEY = 'founder-security:business';
const remember = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* it just opens the first one next time */ } };
const remembered = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export function useBusiness(me: Me) {
  const [chosen, setChosen] = useState(remembered);
  const business = me.businesses.find((b) => b.id === chosen) ?? me.businesses[0];
  const choose = useCallback((id: string) => { remember(id); setChosen(id); }, []);
  return { business, choose };
}
/** Used when a business has just been made or joined, before anything is on screen. */
export const openNext = remember;

/**
 * How each key hung the last time the board was on screen, so only a key that has
 * moved swings. A new business starts with an empty board, so its first keys do.
 */
export const keysSeen = new Map<string, KeyState>();
export const emptyBoard = (bid: string) => { for (const key of RACK) keysSeen.set(`${bid}:${key}`, 'empty'); };

/* ---------- Everything a signed-in page needs ---------- */

type Inside = {
  ws: Workspace;
  me: Me;
  today: string;
  /** What this person may do. The server decides; this only keeps buttons that would be refused off the screen. */
  can: { own: boolean; manage: boolean; read: boolean };
  /** Makes a change and puts the fresh workspace that comes back straight onto the screen. Gives back the new record's id. */
  change: (method: Method, path: string, body?: unknown, options?: Options) => Promise<string>;
  switchTo: (id: string) => void;
};
const InsideContext = createContext<Inside | null>(null);
/** For the few pages that also open for somebody with no business. */
export const useHasBusiness = () => useContext(InsideContext) !== null;

export function useInside(): Inside {
  const value = useContext(InsideContext);
  if (!value) throw new Error('This screen only works inside a business.');
  return value;
}

export function InsideProvider({ ws, me, switchTo, children }: { ws: Workspace; me: Me; switchTo: (id: string) => void; children: ReactNode }) {
  const client = useQueryClient();
  const bid = ws.business.id;
  const role = ws.me.role;
  const change = useCallback(async (method: Method, path: string, body?: unknown, options?: Options) => {
    const { id, workspace } = await api<{ id: string | null; workspace: Workspace }>(method, `/b/${bid}${path}`, body, options);
    client.setQueryData(['workspace', bid], workspace);
    return id ?? '';
  }, [bid, client]);
  const value = useMemo(() => ({
    ws, me, change, switchTo, today: dayOf(),
    can: { own: role === 'owner', manage: role === 'owner' || role === 'admin', read: role !== 'contributor' },
  }), [ws, me, change, switchTo, role]);
  return <InsideContext value={value}>{children}</InsideContext>;
}
