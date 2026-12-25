import { sql } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import { plural } from '../../shared/dates.ts';
import { rateLimits } from '../db/schema.ts';
import { fingerprint } from './crypto.ts';
import { type App, type Ctx, iso, MINUTE, Problem } from './http.ts';

/**
 * Counts attempts in the database, so the limit holds across every server.
 * Email addresses and IP addresses are stored only as fingerprints.
 * Gives back the minutes left to wait, or 0 while there's still room.
 */
async function count(c: Ctx, what: string, who: string, max: number, minutes: number): Promise<number> {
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
  return row && row.hits > max ? Math.max(1, Math.ceil((Date.parse(row.resetsAt) - Date.now()) / MINUTE)) : 0;
}

export async function limit(c: Ctx, what: string, who: string, max: number, minutes: number) {
  const wait = await count(c, what, who, max, minutes);
  if (wait) throw new Problem(429, 'too_many', `Too many tries. Wait ${wait > 90 ? `about ${plural(Math.round(wait / 60), 'hour')}` : plural(wait, 'minute')}, then try again.`);
}
/** For something that can be left out without stopping the person, such as one more email about what they're doing. */
export const within = async (c: Ctx, what: string, who: string, max: number, minutes: number) => !(await count(c, what, who, max, minutes));

/** Nobody types this fast. It stops a program from filling up the database, or the record that everybody else has to read. */
export const steady: MiddlewareHandler<App> = async (c, next) => {
  if (c.req.method !== 'GET') await limit(c, 'change', c.get('user').id, 600, 60);
  await next();
};
