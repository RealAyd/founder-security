import { CATEGORIES, type CategoryId, RACK } from './catalogue/categories.ts';
import { addDays, listOf } from './dates.ts';
import type { Asset, Workspace } from './model.ts';
import { isMailbox, REVIEW_EVERY_DAYS, reviewState } from './tasks.ts';

/* ---------- The key rack: who holds the six things every online business runs on ---------- */

export type RackKey = (typeof RACK)[number];
export type KeyState = 'held' | 'away' | 'unknown' | 'empty';
export type HeldKey = { id: RackKey; label: string; state: KeyState; asset: Asset | null; holder: string; more: number };

/** An app builder such as Lovable or Replit holds the code and runs it, so it counts as both. */
const COVERS: Record<RackKey, readonly CategoryId[]> = { domain: ['domain'], hosting: ['hosting', 'builder'], code: ['code', 'builder'], database: ['database'], payments: ['payments'], email: ['email'] };
const stateOf = (a: Asset): KeyState => (a.owner === 'other' ? 'away' : a.owner === 'unknown' ? 'unknown' : 'held');
const WORST: KeyState[] = ['away', 'unknown', 'held'];

export function rackKeys(ws: Pick<Workspace, 'assets' | 'people'>): HeldKey[] {
  return RACK.map((id) => {
    const label = id === 'email' ? 'Email' : CATEGORIES[id].label;
    const all = ws.assets.filter((a) => COVERS[id].includes(a.category));
    // The mailbox matters most: whoever holds it can reset the rest.
    const mailboxes = id === 'email' ? all.filter(isMailbox) : [];
    const list = (mailboxes.length ? mailboxes : all).sort((a, b) => WORST.indexOf(stateOf(a)) - WORST.indexOf(stateOf(b)));
    const asset = list[0] ?? null;
    if (!asset) return { id, label, state: 'empty', asset, holder: '', more: 0 };
    const state = stateOf(asset);
    const holder = state === 'away' ? (ws.people.find((p) => p.id === asset.ownerPersonId)?.name ?? 'Someone else') : state === 'unknown' ? 'Not sure who' : asset.owner === 'founder' ? 'A founder' : 'The business';
    return { id, label, state, asset, holder, more: list.length - 1 };
  });
}

export function rackSummary(keys: HeldKey[]): string {
  const names = (state: KeyState) => keys.filter((k) => k.state === state).map((k) => k.label.toLowerCase());
  const [held, away, unknown, empty] = [names('held'), names('away'), names('unknown'), names('empty')];
  if (empty.length === keys.length) return 'Hang up your keys. Add the accounts your business runs on, and you’ll see who holds each one.';
  if (held.length === keys.length) return 'You hold all six.';
  return [
    `You hold ${held.length || 'none'} of the six.`,
    away.length && `Someone else has your ${listOf(away)}.`,
    unknown.length && `Nobody has said who holds your ${listOf(unknown)}.`,
    empty.length && `You haven’t added your ${listOf(empty)} yet.`,
  ].filter(Boolean).join(' ');
}

/* ---------- What can't go ahead without this person's yes ---------- */

export function waitingForYou(ws: Pick<Workspace, 'me' | 'approvals' | 'requests' | 'findings'>) {
  const { userId, role } = ws.me;
  const manages = role === 'owner' || role === 'admin';
  const asked = manages ? ws.approvals.filter((a) => a.status === 'waiting' && a.approverId === userId) : [];
  // Only an owner can agree to a price.
  const quotes = role === 'owner' ? ws.requests.filter((r) => r.status === 'quoted') : [];
  const fixes = manages ? ws.findings.filter((f) => f.status === 'proposed') : [];
  return { asked, quotes, fixes, count: asked.length + quotes.length + fixes.length };
}
/** Who else could agree to something: the other owners and administrators. */
export const approversFor = (ws: Pick<Workspace, 'me' | 'members'>) => ws.members.filter((m) => (m.role === 'owner' || m.role === 'admin') && m.userId !== ws.me.userId);

/* ---------- What the calendar has in store ---------- */

export type Coming = { on: string; text: string; to: string };

export function comingUp(ws: Workspace, today: string, days = 60): Coming[] {
  const until = addDays(today, days);
  const out: Coming[] = [];
  const add = (on: string | null | undefined, text: string, to: string) => { if (on && on.slice(0, 10) <= until) out.push({ on: on.slice(0, 10), text, to }); };
  for (const a of ws.assets) add(a.renewsOn, a.renewsOn && a.renewsOn < today ? `${a.name} was due to renew` : `${a.name} renews`, `/app/accounts/${a.id}`);
  for (const p of ws.people) {
    if (p.status === 'left') continue;
    const active = ws.access.filter((a) => a.personId === p.id && a.status === 'active');
    add(p.endsOn, `${p.name}’s last day`, `/app/people/${p.id}`);
    for (const a of active) add(a.endsOn, `${p.name}’s access to ${ws.assets.find((x) => x.id === a.assetId)?.name ?? 'an account'} ${a.endsOn && a.endsOn < today ? 'was due to end' : 'ends'}`, `/app/people/${p.id}`);
    if (reviewState(p, ws.access, today) !== 'none' && p.reviewedAt) add(addDays(p.reviewedAt, REVIEW_EVERY_DAYS), `Review what ${p.name} can reach`, '/app/people/reviews');
  }
  // Two websites can share a domain, and the date may be in the register already.
  const domains = new Map(ws.websites.flatMap((w) => (w.facts.expiresOn ? [[w.domain, { id: w.id, on: w.facts.expiresOn }] as const] : [])));
  for (const [domain, { id, on }] of domains) if (!ws.assets.some((a) => a.category === 'domain' && a.renewsOn === on)) add(on, on < today ? `${domain} ran out` : `${domain} runs out`, `/app/websites/${id}`);
  for (const b of ws.backups) if (b.lastRestoreOn) add(addDays(b.lastRestoreOn, b.everyDays), `Test restoring ${b.what}`, '/app/recovery');
  return out.sort((a, b) => a.on.localeCompare(b.on) || a.text.localeCompare(b.text));
}
