import { and, eq, sql } from 'drizzle-orm';
import { type Breach, readBreach } from '../../shared/personal/breaches.ts';
import type { LookResult, Profile, ProfilePart } from '../../shared/personal/types.ts';
import * as t from '../db/schema.ts';
import type { AppEnv } from '../env.ts';
import { newId } from '../lib/crypto.ts';
import { DAY, type Db, iso, MINUTE } from '../lib/http.ts';
import { Outside, readJson } from '../watch/outside.ts';
import { API, keep, WHO } from './list.ts';

export type EmailRow = typeof t.personalEmails.$inferSelect;
/** When we look again. A week is plenty for something that changes about once a week, for everybody put together. */
const AGAIN: Record<LookResult, number> = { ok: 7 * DAY, busy: 10 * MINUTE, couldnt: 6 * 60 * MINUTE };

/**
 * Looks into one address, which has to be one its owner has shown is theirs. The address goes to Have I Been Pwned,
 * and a scrambled form of it goes to Gravatar. Nobody else is asked, and neither is told who's asking.
 * What comes back is saved as it is, except that we keep which things a profile shows and not what it says.
 */
export async function lookUp(env: AppEnv, db: Db, row: Pick<EmailRow, 'id' | 'email'>, now = Date.now()): Promise<{ result: LookResult; fresh: Breach[] }> {
  const outside = new Outside(env, 3);
  const mine = eq(t.personalEmails.id, row.id);
  const [leaks, profile] = await Promise.all([leaksOf(env, outside, row.email), profileOf(outside, row.email)]);
  if (!Array.isArray(leaks)) {
    await db.update(t.personalEmails).set({ result: leaks, dueAt: iso(now + AGAIN[leaks]) }).where(mine);
    return { result: leaks, fresh: [] };
  }
  const found = JSON.stringify(leaks.map((b) => ({ id: newId('lek'), breach: b.name })));
  const [, added] = await db.batch([
    keep(db, leaks),
    // Read from the address itself, so that if it's been taken off in the meantime there's nothing to add to.
    db.insert(t.personalLeaks).select(sql`select f.value->>'id', e.id, f.value->>'breach', ${iso(now)}, null from json_each(${found}) f join personal_emails e on e.id = ${row.id} where true`).onConflictDoNothing().returning({ breach: t.personalLeaks.breach }),
    db.delete(t.personalLeaks).where(and(eq(t.personalLeaks.emailId, row.id), sql`${t.personalLeaks.breach} not in (select value->>'breach' from json_each(${found}))`)),
    db.update(t.personalEmails).set({ checkedAt: iso(now), result: 'ok', dueAt: iso(now + AGAIN.ok), ...(profile === undefined ? {} : { profile }) }).where(mine),
  ] as const);
  const names = new Set((added as { breach: string }[]).map((l) => l.breach));
  return { result: 'ok', fresh: leaks.filter((b) => names.has(b.name)) };
}

/** Which hacked companies had it. Only the ones Have I Been Pwned knows about, and not the ones it keeps back for the owner to see on its own website. */
async function leaksOf(env: AppEnv, outside: Outside, email: string): Promise<Breach[] | 'busy' | 'couldnt'> {
  const { reply } = await outside.ask(`${API}/breachedAccount/${encodeURIComponent(email)}?truncateResponse=false`, { headers: { ...WHO, 'hibp-api-key': env.HIBP_API_KEY ?? '' }, read: 2_000_000 });
  // "Not found" is how they say there's nothing, and it comes without a page. One with a page means the address we asked is gone, which is no answer at all.
  if (reply?.status === 404 && !reply.body.trim()) return [];
  if (reply?.status === 429) return 'busy';
  const said = reply?.status === 200 ? readJson<unknown>(reply.body) : null;
  if (Array.isArray(said)) return said.map(readBreach).filter((b) => b !== null);
  console.error(JSON.stringify({ event: 'leaks', status: reply?.status ?? 'silent' }));
  return 'couldnt';
}

/** The public profile that goes with an address. Nothing at all if there isn't one, or undefined if we couldn't tell. */
async function profileOf(outside: Outside, email: string): Promise<Profile | null | undefined> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email)));
  const scrambled = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
  const { reply } = await outside.ask(`https://api.gravatar.com/v3/profiles/${scrambled}`, { headers: WHO, read: 65_536 });
  if (reply?.status === 404) return null;
  const said = reply?.status === 200 ? readJson<Record<string, unknown>>(reply.body) : null;
  const url = said && typeof said.profile_url === 'string' && /^https:\/\/gravatar\.com\/[\w.-]{1,100}$/.test(said.profile_url) ? said.profile_url : '';
  if (!said || !url) return undefined;
  const photo = await outside.ask(`https://gravatar.com/avatar/${scrambled}?d=404`, { method: 'HEAD', headers: WHO });
  const has = (key: string) => typeof said[key] === 'string' && said[key].trim() !== '';
  const shows = ([
    ['photo', photo.reply?.status === 200], ['name', has('display_name')], ['place', has('location')], ['work', has('job_title') || has('company')], ['about', has('description')],
    ['accounts', Array.isArray(said.verified_accounts) && said.verified_accounts.length > 0],
  ] satisfies [ProfilePart, boolean][]).filter(([, is]) => is).map(([part]) => part);
  return shows.length ? { url, shows } : null;
}
