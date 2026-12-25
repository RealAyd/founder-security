import type { Context as HonoContext, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { drizzle } from 'drizzle-orm/d1';
import { and, eq, gt } from 'drizzle-orm';
import type { z } from 'zod';
import type { Role, StaffRole } from '../../shared/model.ts';
import { findSecretsIn, secretMessage } from '../../shared/secret-guard.ts';
import { businesses, memberships, sessions, staff, users } from '../db/schema.ts';
import type { AppEnv } from '../env.ts';
import { fingerprint } from './crypto.ts';

export type Db = ReturnType<typeof connect>;
export const connect = (database: D1Database) => drizzle(database);
export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Business = typeof businesses.$inferSelect;
export type App = {
  Bindings: AppEnv;
  Variables: { db: Db; user: User; session: Session; business: Business; role: Role; staffRole: StaffRole };
};
export type Ctx = HonoContext<App>;

/** An error meant for the person using the product. The code lets the app react to it. */
export class Problem extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 503, readonly code: string, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}
export const notFound = (what = 'That') => new Problem(404, 'not_found', `${what} could not be found. It may have been removed.`);
/** Whether the database itself turned a change down, and for this reason. Nothing that was sent with it has been saved. */
export const turnedDown = (error: unknown, why: string): boolean => error instanceof Error && (error.message.includes(why) || turnedDown(error.cause, why));
export const iso = (at = Date.now()) => new Date(at).toISOString();
export const MINUTE = 60_000;
export const DAY = 86_400_000;

/* ---------- Every request ---------- */

export const openDatabase: MiddlewareHandler<App> = async (c, next) => {
  c.set('db', connect(c.env.DB));
  await next();
};

/**
 * Moves a visit that isn't encrypted to https before anything is answered. Cloudflare does this for the pages it hands out by
 * itself, but only once somebody has switched that on for the domain, so the app and the API don't rely on it.
 */
export const encrypted: MiddlewareHandler<App> = async (c, next) => {
  const url = new URL(c.req.url);
  if (url.protocol === 'https:' || !secure(c.env)) return next();
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') throw new Problem(403, 'not_encrypted', 'Put https:// at the start of the address, then try again.');
  url.protocol = 'https:';
  return c.redirect(url.href, 301);
};

/** Refuses writes that did not come from our own pages, whatever cookies they carry. */
export const sameOriginOnly: MiddlewareHandler<App> = async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const origin = c.req.header('origin');
    const site = c.req.header('sec-fetch-site');
    if (origin !== c.env.APP_ORIGIN || (site && site !== 'same-origin')) throw new Problem(403, 'wrong_origin', 'This request did not come from our website.');
  }
  await next();
};

export const securityHeaders: MiddlewareHandler<App> = async (c, next) => {
  await next();
  c.header('cache-control', 'no-store');
  c.header('x-content-type-options', 'nosniff');
  c.header('referrer-policy', 'no-referrer');
  c.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
  c.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
};

/** Reads, checks and tidies a request body. Anything that looks like a password or key is refused. */
export async function body<T extends z.ZodType>(c: Ctx, schema: T, options: { mayContainCodes?: boolean } = {}): Promise<z.output<T>> {
  if (!c.req.header('content-type')?.startsWith('application/json')) throw new Problem(415, 'not_json', 'Send this as JSON.');
  let value: unknown;
  try {
    value = JSON.parse(await c.req.text());
  } catch {
    throw new Problem(400, 'not_json', 'That request could not be read.');
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.') || 'form', i.message]));
    throw new Problem(422, 'invalid', parsed.error.issues[0]?.message ?? 'Check what you entered.', { fields });
  }
  if (!options.mayContainCodes) refuseSecrets(parsed.data);
  return parsed.data;
}
export function refuseSecrets(value: unknown) {
  const found = findSecretsIn(value);
  if (!found.length) return;
  console.log(JSON.stringify({ event: 'secret_refused', kinds: found.map((f) => f.kind) }));
  throw new Problem(422, 'secret', secretMessage(found));
}

/* ---------- Who is asking ---------- */

const IDLE_DAYS = 7;
const RECENT_MINUTES = 15;
const secure = (env: AppEnv) => env.APP_ORIGIN.startsWith('https://');
export const cookieName = (env: AppEnv, name: 'session' | 'flow' | 'door') => (secure(env) ? `__Host-${name}` : name);
export const cookieOptions = (env: AppEnv, seconds: number) => ({ path: '/', httpOnly: true, secure: secure(env), sameSite: 'Lax' as const, maxAge: seconds });

export async function currentSession(c: Ctx): Promise<{ session: Session; user: User } | null> {
  const token = getCookie(c, cookieName(c.env, 'session'));
  if (!token || token.length > 100) return null;
  const db = c.get('db');
  const [row] = await db.select({ session: sessions, user: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, await fingerprint(c.env, 'session', token)), gt(sessions.expiresAt, iso()), gt(sessions.lastSeenAt, iso(Date.now() - IDLE_DAYS * DAY)))).limit(1);
  if (!row) return null;
  if (Date.now() - Date.parse(row.session.lastSeenAt) > 10 * MINUTE) {
    const lastSeenAt = iso();
    c.executionCtx.waitUntil(db.batch([
      db.update(sessions).set({ lastSeenAt }).where(eq(sessions.id, row.session.id)),
      db.update(users).set({ lastSeenAt }).where(eq(users.id, row.user.id)),
    ]));
  }
  return row;
}

export const signedIn: MiddlewareHandler<App> = async (c, next) => {
  const row = await currentSession(c);
  if (!row) throw new Problem(401, 'signed_out', 'Sign in to continue.');
  c.set('user', row.user);
  c.set('session', row.session);
  await next();
};

/** For anything that could hand over an account or lose data: prove it is still you. */
export function requireRecent(c: Ctx) {
  if (Date.now() - Date.parse(c.get('session').verifiedAt) > RECENT_MINUTES * MINUTE) {
    throw new Problem(403, 'confirm_identity', 'Confirm it’s you before you continue.');
  }
}

/**
 * Every customer route runs behind this. A business you do not belong to
 * looks exactly like one that does not exist.
 */
export const member: MiddlewareHandler<App> = async (c, next) => {
  const [row] = await c.get('db').select({ business: businesses, role: memberships.role }).from(memberships).innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(memberships.businessId, c.req.param('bid') ?? ''), eq(memberships.userId, c.get('user').id))).limit(1);
  if (!row) throw notFound('That business');
  c.set('business', row.business);
  c.set('role', row.role);
  await next();
};

export const only = (...roles: Role[]): MiddlewareHandler<App> => async (c, next) => {
  if (!roles.includes(c.get('role'))) throw new Problem(403, 'not_allowed', 'Your role does not allow this. Ask an owner of the business.');
  await next();
};
export const managers = only('owner', 'admin');
export const owners = only('owner');
export const readers = only('owner', 'admin', 'viewer');

/**
 * Our own staff must sign in with a passkey, which cannot be phished or read out
 * over the phone, and must have email codes switched off, so that someone who
 * breaks into a staff mailbox still cannot get in here. They need a name as well,
 * because customers see who wrote to them.
 */
export const staffOnly: MiddlewareHandler<App> = async (c, next) => {
  const [row] = await c.get('db').select().from(staff).where(eq(staff.userId, c.get('user').id)).limit(1);
  if (!row) throw notFound('That page');
  if (c.get('session').method !== 'passkey') throw new Problem(403, 'staff_passkey', 'Staff pages need you to sign in with a passkey.');
  if (!c.get('user').passkeyOnly) throw new Problem(403, 'staff_passkey_only', 'Set your account to passkeys only before you open staff pages.');
  if (!c.get('user').name) throw new Problem(403, 'staff_name', 'Add your name before you open staff pages. Customers see it on your messages.');
  c.set('staffRole', row.role);
  await next();
};
/** Administrators can do everything other staff can. */
export const staffRole = (...roles: StaffRole[]): MiddlewareHandler<App> => async (c, next) => {
  const role = c.get('staffRole');
  if (role !== 'admin' && !roles.includes(role)) throw new Problem(403, 'not_allowed', 'Your staff role does not allow this.');
  await next();
};

/** Where a request came from. A home or an office is given a whole block of IPv6 addresses, so the block counts as one caller. */
export function callerIp(c: Ctx): string {
  const ip = (c.req.header('cf-connecting-ip') ?? 'local').toLowerCase();
  if (!ip.includes(':')) return ip;
  const old = /^::ffff:([\d.]+)$/.exec(ip);
  if (old) return old[1]!;
  // "::" stands for as many zeros as are missing.
  const [front = [], back = []] = ip.split('::').map((half) => half.split(':').filter(Boolean));
  return [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back].slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':');
}
