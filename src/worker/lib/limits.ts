import { sql } from 'drizzle-orm';
import { rateLimits } from '../db/schema.ts';
import { fingerprint } from './crypto.ts';
import { type Ctx, iso, MINUTE, Problem } from './http.ts';

/**
 * Counts attempts in the database, so the limit holds across every server.
 * Email addresses and IP addresses are stored only as fingerprints.
 */
export async function limit(c: Ctx, what: string, who: string, max: number, minutes: number) {
  const key = `${what}:${await fingerprint(c.env, 'limit', who)}`;
  const now = iso();
  const resetsAt = iso(Date.now() + minutes * MINUTE);
  const [row] = await c.get('db').insert(rateLimits).values({ key, hits: 1, resetsAt }).onConflictDoUpdate({
    target: rateLimits.key,
    set: {
      hits: sql`case when ${rateLimits.resetsAt} <= ${now} then 1 else ${rateLimits.hits} + 1 end`,
      resetsAt: sql`case when ${rateLimits.resetsAt} <= ${now} then ${resetsAt} else ${rateLimits.resetsAt} end`,
    },
  }).returning();
  if (row && row.hits > max) {
    const wait = Math.max(1, Math.ceil((Date.parse(row.resetsAt) - Date.now()) / MINUTE));
    throw new Problem(429, 'too_many', `Too many tries. Wait ${wait} ${wait === 1 ? 'minute' : 'minutes'}, then try again.`);
  }
}
