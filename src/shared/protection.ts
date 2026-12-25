import type { Status } from './assessment/types.ts';
import { CATEGORY_IDS, type CategoryId } from './catalogue/categories.ts';
import type { Asset, Workspace } from './model.ts';
import { isMailbox } from './tasks.ts';

/** What to do next about signing in to one account. Always one thing, so nobody has to weigh up a list. */
export type Advice = { tone: Status; action: string };

export function protectionAdvice(a: Asset, ws: Pick<Workspace, 'access' | 'people'>): Advice {
  if (a.twoStep === 'off') return { tone: 'attention', action: 'Turn on two-step sign-in' };
  if (a.twoStep === 'unknown') return { tone: 'unverified', action: 'Check whether two-step sign-in is on' };
  if (a.recovery !== 'ready') return { tone: 'improve', action: 'Review the recovery settings' };
  if (a.twoStep === 'not_offered') return { tone: 'improve', action: 'Use a long password you use nowhere else' };
  const admins = new Set(ws.access.filter((x) => x.assetId === a.id && x.status === 'active' && x.level !== 'member').map((x) => x.personId));
  const team = ws.people.filter((p) => p.status !== 'left').length;
  if (a.criticality === 'essential' && team > 1 && admins.size < 2) return { tone: 'improve', action: 'Confirm a second person can get in' };
  return { tone: 'good', action: 'Nothing to do' };
}

const FIRST: CategoryId[] = ['domain', 'hosting', 'builder', 'database', 'code', 'payments', 'stores', 'vault'];
/** Email comes first: whoever can read it can reset the password on almost everything else. */
export function byImportance(assets: Asset[]): Asset[] {
  const place = (a: Asset) => { if (isMailbox(a)) return -1; const i = FIRST.indexOf(a.category); return i >= 0 ? i : FIRST.length + CATEGORY_IDS.indexOf(a.category); };
  return [...assets].sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
}
