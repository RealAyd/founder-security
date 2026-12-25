import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import { and, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { brand } from '../../shared/brand.ts';
import { email, STAFF_ROLES } from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { fingerprint, newId, newLoginCode, newRecoveryCode, newToken, sameText } from '../lib/crypto.ts';
import {
  type App, body, callerIp, cookieName, cookieOptions, type Ctx, currentSession, DAY, iso, MINUTE, notFound, Problem, refuseSecrets, requireRecent, signedIn, turnedDown, type User,
} from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import { sendMail, tryMail } from '../lib/mail.ts';
import { actorName, audit, auditMe, run, type Statement } from '../lib/write.ts';

const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const CODE_TRIES = 5;

/* ---------- A short-lived cookie that ties a code or passkey challenge to the browser that asked for it ---------- */

async function startFlow(c: Ctx): Promise<string> {
  const token = newToken();
  setCookie(c, cookieName(c.env, 'flow'), token, cookieOptions(c.env, CODE_MINUTES * 60));
  return fingerprint(c.env, 'flow', token);
}
async function currentFlow(c: Ctx): Promise<string> {
  const token = getCookie(c, cookieName(c.env, 'flow'));
  if (!token || token.length > 100) throw new Problem(400, 'start_again', 'That took too long. Start again.');
  return fingerprint(c.env, 'flow', token);
}

/** "Chrome on Windows" is enough to recognise a session. The full browser string is not kept. */
export function describeDevice(agent = ''): string {
  const browser = /Edg\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\/|CriOS\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'A browser';
  const system = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android' : /Mac OS X/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
}

async function startSession(c: Ctx, user: User, method: 'code' | 'passkey' | 'recovery') {
  const db = c.get('db');
  const token = newToken();
  const now = iso();
  const statements: Statement[] = [
    db.insert(t.sessions).values({
      id: newId('ses'), tokenHash: await fingerprint(c.env, 'session', token), userId: user.id, method, device: describeDevice(c.req.header('user-agent')),
      lastSeenAt: now, verifiedAt: now, expiresAt: iso(Date.now() + SESSION_DAYS * DAY),
    }),
    db.update(t.users).set({ lastSeenAt: now }).where(eq(t.users.id, user.id)),
  ];
  // Signing in again takes the place of whatever this browser was signed in with, so no spare session is left behind.
  const old = getCookie(c, cookieName(c.env, 'session'));
  if (old) statements.push(db.delete(t.sessions).where(eq(t.sessions.tokenHash, await fingerprint(c.env, 'session', old))));
  c.set('user', user);
  if (method === 'recovery') statements.push(...await auditMe(c, 'me.recovery_used'));
  // The first administrator is named in a secret, and only an address that has just been proved can match. Once there
  // is one, the secret does nothing, so somebody who was removed can't come back by signing in again.
  const named = (c.env.STAFF_EMAILS ?? '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  if (named.includes(user.email) && !(await db.select({ id: t.staff.userId }).from(t.staff).where(eq(t.staff.role, 'admin')).limit(1)).length) {
    statements.push(
      db.insert(t.staff).values({ userId: user.id, role: 'admin' }).onConflictDoUpdate({ target: t.staff.userId, set: { role: 'admin' } }),
      audit(c, 'staff.add', `${actorName(c)} (${STAFF_ROLES.admin.label})`, { businessId: null, staff: true }),
    );
  }
  await run(c, statements);
  deleteCookie(c, cookieName(c.env, 'flow'), cookieOptions(c.env, 0));
  setCookie(c, cookieName(c.env, 'session'), token, cookieOptions(c.env, SESSION_DAYS * 86_400));
}

/* ---------- Emailed codes ---------- */

type Purpose = 'sign_in' | 'confirm' | 'change_email';
const codeHash = (c: Ctx, purpose: Purpose, flow: string, code: string, userId = '') => fingerprint(c.env, `code:${purpose}:${userId}`, `${flow}:${code}`);

async function sendCode(c: Ctx, to: string, purpose: Purpose, userId = '') {
  const flowHash = await startFlow(c);
  const code = newLoginCode();
  await c.get('db').insert(t.loginCodes).values({ flowHash, email: to, codeHash: await codeHash(c, purpose, flowHash, code, userId), expiresAt: iso(Date.now() + CODE_MINUTES * MINUTE) });
  const wording = {
    sign_in: ['Your sign-in code', 'Use this code to sign in. It works once, for 10 minutes, in the browser where you asked for it.'],
    confirm: ['Your confirmation code', 'Use this code to confirm it’s you. It works once, for 10 minutes.'],
    change_email: ['Confirm your new email address', 'Use this code to finish changing your email address. It works once, for 10 minutes.'],
  }[purpose];
  await sendMail(c.env, { to, subject: wording[0]!, lines: [wording[1]!], code: `${code.slice(0, 4)} ${code.slice(4)}`, footer: `Never read this code out or send it to anyone, including us. If you didn’t ask for it, you can ignore this email.` });
}

/** Checks a code and uses it up. A wrong code, an expired one and one for another purpose all look the same. */
async function useCode(c: Ctx, code: string, purpose: Purpose, userId = ''): Promise<string> {
  const db = c.get('db');
  const flowHash = await currentFlow(c);
  // Counted before it is compared, so tries sent at the same moment cannot slip past the limit.
  const [row] = await db.update(t.loginCodes).set({ attempts: sql`${t.loginCodes.attempts} + 1` })
    .where(and(eq(t.loginCodes.flowHash, flowHash), lt(t.loginCodes.attempts, CODE_TRIES), gt(t.loginCodes.expiresAt, iso()))).returning();
  const expected = await codeHash(c, purpose, flowHash, code, userId);
  if (!row || !sameText(row.codeHash, expected)) throw new Problem(400, 'wrong_code', 'That code isn’t right, or it has expired. Check it, or ask for a new one.');
  const used = await db.delete(t.loginCodes).where(eq(t.loginCodes.flowHash, flowHash)).returning({ email: t.loginCodes.email });
  if (!used.length) throw new Problem(400, 'wrong_code', 'That code has already been used. Ask for a new one.');
  return row.email;
}
const code = z.string().transform((s) => s.replace(/\D/g, '')).pipe(z.string().regex(/^\d{8}$/, 'Enter the 8 digits from the email.'));

/* ---------- Passkeys ---------- */

const rpID = (c: Ctx) => new URL(c.env.APP_ORIGIN).hostname;

async function takeChallenge(c: Ctx, purpose: 'sign_in' | 'register' | 'confirm', userId: string | null) {
  const flowHash = await currentFlow(c);
  // Deleting it as it is read means a challenge can only ever be answered once.
  const [row] = await c.get('db').delete(t.challenges).where(eq(t.challenges.flowHash, flowHash)).returning();
  if (!row || row.purpose !== purpose || row.userId !== userId || row.expiresAt < iso()) throw new Problem(400, 'start_again', 'That took too long. Start again.');
  return row.challenge;
}
async function saveChallenge(c: Ctx, challenge: string, purpose: 'sign_in' | 'register' | 'confirm', userId: string | null) {
  await c.get('db').insert(t.challenges).values({ flowHash: await startFlow(c), challenge, purpose, userId, expiresAt: iso(Date.now() + 5 * MINUTE) });
}

const passkeyFailed = () => new Problem(400, 'passkey_failed', 'That passkey didn’t work. Try again, or sign in another way.');

async function checkPasskey(c: Ctx, response: AuthenticationResponseJSON, purpose: 'sign_in' | 'confirm', userId: string | null) {
  const db = c.get('db');
  const expectedChallenge = await takeChallenge(c, purpose, userId);
  const [row] = await db.select({ key: t.passkeys, user: t.users }).from(t.passkeys).innerJoin(t.users, eq(t.users.id, t.passkeys.userId)).where(eq(t.passkeys.id, response.id)).limit(1);
  if (!row || (userId && row.user.id !== userId)) throw passkeyFailed();
  const handle = response.response.userHandle;
  if (handle && isoBase64URL.toUTF8String(handle) !== row.user.id) throw passkeyFailed();
  const result = await verifyAuthenticationResponse({
    response, expectedChallenge, expectedOrigin: c.env.APP_ORIGIN, expectedRPID: rpID(c), requireUserVerification: true,
    credential: { id: row.key.id, publicKey: isoBase64URL.toBuffer(row.key.publicKey), counter: row.key.counter, transports: row.key.transports as never },
  }).catch(() => null);
  if (!result?.verified) throw passkeyFailed();
  await db.update(t.passkeys).set({ counter: result.authenticationInfo.newCounter, lastUsedAt: iso() }).where(eq(t.passkeys.id, row.key.id));
  return row.user;
}
/** The library checks the contents. This checks the overall shape before anything touches it. */
const passkeyResponse = z.object({ response: z.looseObject({ id: z.string().max(1400), rawId: z.string().max(1400), type: z.literal('public-key'), response: z.record(z.string(), z.unknown()) }) });

/* ---------- Signing in ---------- */

export const auth = new Hono<App>()
  .post('/code', async (c) => {
    await limit(c, 'code-ip', callerIp(c), 20, 60);
    const { email: to } = await body(c, z.object({ email }));
    // The small limit is for one address asked for from one place. If it were for the address alone, anyone who knew it could
    // keep its owner out by using all of them up. The larger one is there so nobody's inbox can be filled.
    await limit(c, 'code-both', `${to} ${callerIp(c)}`, 5, 60);
    await limit(c, 'code-email', to, 30, 60);
    const [user] = await c.get('db').select().from(t.users).where(eq(t.users.email, to)).limit(1);
    if (user?.passkeyOnly) {
      // Same answer on screen either way, so nobody can use this page to find out who has an account.
      await startFlow(c);
      await sendMail(c.env, { to, subject: 'Sign in with your passkey', lines: ['Someone, probably you, asked for a sign-in code. Your account only accepts passkeys, so we haven’t sent one.', 'If you have lost your passkeys, use one of your recovery codes on the sign-in page.'], button: { label: 'Go to sign in', path: '/app/sign-in' } });
    } else {
      await sendCode(c, to, 'sign_in');
    }
    return c.json({ ok: true });
  })

  .post('/code/verify', async (c) => {
    await limit(c, 'verify-ip', callerIp(c), 60, 60);
    const input = await body(c, z.object({ code }), { mayContainCodes: true });
    const address = await useCode(c, input.code, 'sign_in');
    const db = c.get('db');
    const [created] = await db.insert(t.users).values({ id: newId('usr'), email: address }).onConflictDoNothing().returning();
    const [user] = created ? [created] : await db.select().from(t.users).where(eq(t.users.email, address)).limit(1);
    // Passkey-only could have been switched on after the code was sent.
    if (!user || user.passkeyOnly) throw new Problem(403, 'passkey_only', 'This account only accepts passkeys.');
    await startSession(c, user, 'code');
    return c.json({ ok: true, isNew: Boolean(created) });
  })

  .post('/passkey/options', async (c) => {
    await limit(c, 'passkey-ip', callerIp(c), 60, 60);
    const options = await generateAuthenticationOptions({ rpID: rpID(c), userVerification: 'required' });
    await saveChallenge(c, options.challenge, 'sign_in', null);
    return c.json(options);
  })

  .post('/passkey/verify', async (c) => {
    const { response } = await body(c, passkeyResponse, { mayContainCodes: true });
    const user = await checkPasskey(c, response as unknown as AuthenticationResponseJSON, 'sign_in', null);
    await startSession(c, user, 'passkey');
    return c.json({ ok: true });
  })

  .post('/recovery', async (c) => {
    // Only for each place, not each address. A code is far too long to guess, and this is the last way in for somebody who has lost everything else.
    await limit(c, 'recovery-ip', callerIp(c), 10, 60);
    const input = await body(c, z.object({ email, code: z.string().trim().toLowerCase().max(40) }), { mayContainCodes: true });
    const db = c.get('db');
    const [user] = await db.select().from(t.users).where(eq(t.users.email, input.email)).limit(1);
    const hash = await fingerprint(c.env, `recovery:${user?.id ?? ''}`, input.code.replace(/[^a-z0-9]/g, ''));
    const [used] = await db.update(t.recoveryCodes).set({ usedAt: iso() }).where(and(eq(t.recoveryCodes.codeHash, hash), isNull(t.recoveryCodes.usedAt))).returning();
    if (!user || !used || used.userId !== user.id) throw new Problem(400, 'wrong_code', 'That email and recovery code don’t match, or the code has been used.');
    await startSession(c, user, 'recovery');
    c.executionCtx.waitUntil(tryMail(c.env, [{ to: user.email, subject: 'A recovery code was used', lines: ['Someone, probably you, just signed in with one of your recovery codes. That code no longer works.', 'If it wasn’t you, sign in now, end every other session and create new recovery codes.'], button: { label: 'Check your sign-in settings', path: '/app/settings/sign-in' } }]));
    return c.json({ ok: true });
  })

  .post('/sign-out', async (c) => {
    const row = await currentSession(c);
    if (row) await c.get('db').delete(t.sessions).where(eq(t.sessions.id, row.session.id));
    deleteCookie(c, cookieName(c.env, 'session'), cookieOptions(c.env, 0));
    return c.json({ ok: true });
  });

/* ---------- Your own sign-in settings ---------- */

const warn = (c: Ctx, subject: string, line: string) => c.executionCtx.waitUntil(tryMail(c.env, [{
  to: c.get('user').email, subject, lines: [line, 'If this wasn’t you, sign in now, end every other session and check your passkeys.'], button: { label: 'Check your sign-in settings', path: '/app/settings/sign-in' },
}]));

/** Before any change to how somebody signs in. Each one goes in the record of every business they can reach, so there's a limit to how many. */
async function careful(c: Ctx) {
  requireRecent(c);
  await limit(c, 'sign-in-change', c.get('user').id, 30, 60);
}

async function replaceRecoveryCodes(c: Ctx): Promise<{ codes: string[]; statements: Statement[] }> {
  const db = c.get('db');
  const userId = c.get('user').id;
  const codes = Array.from({ length: 10 }, newRecoveryCode);
  const hashes = await Promise.all(codes.map((x) => fingerprint(c.env, `recovery:${userId}`, x.replaceAll('-', ''))));
  return { codes, statements: [db.delete(t.recoveryCodes).where(eq(t.recoveryCodes.userId, userId)), db.insert(t.recoveryCodes).values(hashes.map((codeHash) => ({ codeHash, userId })))] };
}

export const identity = new Hono<App>()
  .use(signedIn)

  .get('/', async (c) => {
    const db = c.get('db');
    const me = c.get('user').id;
    const [keys, sessions, codes] = await db.batch([
      db.select({ id: t.passkeys.id, name: t.passkeys.name, synced: t.passkeys.synced, createdAt: t.passkeys.createdAt, lastUsedAt: t.passkeys.lastUsedAt }).from(t.passkeys).where(eq(t.passkeys.userId, me)),
      db.select({ id: t.sessions.id, device: t.sessions.device, method: t.sessions.method, createdAt: t.sessions.createdAt, lastSeenAt: t.sessions.lastSeenAt }).from(t.sessions).where(and(eq(t.sessions.userId, me), gt(t.sessions.expiresAt, iso()))),
      db.select({ left: sql<number>`count(*)` }).from(t.recoveryCodes).where(and(eq(t.recoveryCodes.userId, me), isNull(t.recoveryCodes.usedAt))),
    ]);
    return c.json({ passkeys: keys, sessions: sessions.map((s) => ({ ...s, current: s.id === c.get('session').id })), recoveryCodesLeft: codes[0]?.left ?? 0, passkeyOnly: c.get('user').passkeyOnly });
  })

  /* Prove it is still you, before something sensitive. */
  .post('/confirm/code', async (c) => {
    if (c.get('user').passkeyOnly) throw new Problem(403, 'passkey_only', 'Use your passkey to confirm.');
    await limit(c, 'confirm', c.get('user').id, 6, 60);
    await sendCode(c, c.get('user').email, 'confirm', c.get('user').id);
    return c.json({ ok: true });
  })
  .post('/confirm/code/verify', async (c) => {
    const input = await body(c, z.object({ code }), { mayContainCodes: true });
    if (c.get('user').passkeyOnly) throw new Problem(403, 'passkey_only', 'Use your passkey to confirm.');
    await useCode(c, input.code, 'confirm', c.get('user').id);
    await c.get('db').update(t.sessions).set({ verifiedAt: iso() }).where(eq(t.sessions.id, c.get('session').id));
    return c.json({ ok: true });
  })
  .post('/confirm/passkey/options', async (c) => {
    const mine = await c.get('db').select({ id: t.passkeys.id, transports: t.passkeys.transports }).from(t.passkeys).where(eq(t.passkeys.userId, c.get('user').id));
    if (!mine.length) throw new Problem(409, 'no_passkey', 'You have no passkeys yet. Use an email code.');
    const options = await generateAuthenticationOptions({ rpID: rpID(c), userVerification: 'required', allowCredentials: mine as never });
    await saveChallenge(c, options.challenge, 'confirm', c.get('user').id);
    return c.json(options);
  })
  .post('/confirm/passkey/verify', async (c) => {
    const { response } = await body(c, passkeyResponse, { mayContainCodes: true });
    await checkPasskey(c, response as unknown as AuthenticationResponseJSON, 'confirm', c.get('user').id);
    // Answering with a passkey also upgrades a session that began with an email code.
    await c.get('db').update(t.sessions).set({ verifiedAt: iso(), method: 'passkey' }).where(eq(t.sessions.id, c.get('session').id));
    return c.json({ ok: true });
  })

  .post('/passkeys/options', async (c) => {
    requireRecent(c);
    const user = c.get('user');
    const existing = await c.get('db').select({ id: t.passkeys.id, transports: t.passkeys.transports }).from(t.passkeys).where(eq(t.passkeys.userId, user.id));
    if (existing.length >= 10) throw new Problem(409, 'too_many', 'You already have 10 passkeys. Remove one first.');
    const options = await generateRegistrationOptions({
      rpName: brand.name, rpID: rpID(c), userName: user.email, userDisplayName: user.name || user.email, userID: isoBase64URL.toBuffer(isoBase64URL.fromUTF8String(user.id)),
      attestationType: 'none', excludeCredentials: existing, authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    await saveChallenge(c, options.challenge, 'register', user.id);
    return c.json(options);
  })
  .post('/passkeys', async (c) => {
    await careful(c);
    const input = await body(c, passkeyResponse.extend({ name: z.string().trim().max(60).default('') }), { mayContainCodes: true });
    // The device's own answer is full of random text. The name is something a person typed.
    refuseSecrets(input.name);
    const expectedChallenge = await takeChallenge(c, 'register', c.get('user').id);
    const result = await verifyRegistrationResponse({ response: input.response as unknown as RegistrationResponseJSON, expectedChallenge, expectedOrigin: c.env.APP_ORIGIN, expectedRPID: rpID(c), requireUserVerification: true }).catch(() => null);
    if (!result?.verified) throw new Problem(400, 'passkey_failed', 'That passkey could not be saved. Try again.');
    const { credential, credentialBackedUp } = result.registrationInfo;
    await run(c, [c.get('db').insert(t.passkeys).values({
      id: credential.id, userId: c.get('user').id, publicKey: isoBase64URL.fromBuffer(credential.publicKey), counter: credential.counter, transports: credential.transports ?? [], synced: credentialBackedUp,
      name: input.name || describeDevice(c.req.header('user-agent')),
    }), ...await auditMe(c, 'me.passkey_add')]).catch((error: unknown) => {
      throw turnedDown(error, 'UNIQUE constraint failed: passkeys.id') ? new Problem(409, 'passkey_exists', 'That passkey is already saved.') : error;
    });
    warn(c, 'A passkey was added to your account', 'A new passkey can now be used to sign in as you.');
    return c.json({ ok: true });
  })
  .delete('/passkeys/:id', async (c) => {
    await careful(c);
    const db = c.get('db');
    const me = c.get('user').id;
    const mine = await db.select({ id: t.passkeys.id }).from(t.passkeys).where(eq(t.passkeys.userId, me));
    if (!mine.some((k) => k.id === c.req.param('id'))) throw notFound('That passkey');
    if (c.get('user').passkeyOnly && mine.length === 1) throw new Problem(409, 'last_passkey', 'This is your only passkey. Allow email codes again before you remove it.');
    await run(c, [db.delete(t.passkeys).where(and(eq(t.passkeys.id, c.req.param('id')), eq(t.passkeys.userId, me))), ...await auditMe(c, 'me.passkey_remove')]);
    warn(c, 'A passkey was removed from your account', 'One of your passkeys can no longer be used to sign in.');
    return c.json({ ok: true });
  })

  .post('/passkey-only', async (c) => {
    await careful(c);
    const { on } = await body(c, z.object({ on: z.boolean() }));
    const db = c.get('db');
    const me = c.get('user').id;
    if (!on) {
      // Recovery codes go as well. They'd still sign somebody in, and there'd be nowhere on screen to see or replace them.
      await run(c, [db.update(t.users).set({ passkeyOnly: false }).where(eq(t.users.id, me)), db.delete(t.recoveryCodes).where(eq(t.recoveryCodes.userId, me)), ...await auditMe(c, 'me.codes_on')]);
      warn(c, 'Email codes can be used to sign in again', 'You turned off “passkeys only”, so your account now accepts emailed codes.');
      return c.json({ ok: true, codes: [] });
    }
    const [key] = await db.select({ id: t.passkeys.id }).from(t.passkeys).where(eq(t.passkeys.userId, me)).limit(1);
    if (!key) throw new Problem(409, 'no_passkey', 'Add a passkey first.');
    const { codes, statements } = await replaceRecoveryCodes(c);
    await run(c, [
      ...statements, db.update(t.users).set({ passkeyOnly: true }).where(eq(t.users.id, me)),
      // Anywhere else that's signed in could have got there with an emailed code, so everywhere else starts again.
      db.delete(t.sessions).where(and(eq(t.sessions.userId, me), ne(t.sessions.id, c.get('session').id))),
      ...await auditMe(c, 'me.passkey_only'),
    ]);
    warn(c, 'Your account now only accepts passkeys', 'Emailed codes no longer work for your account.');
    return c.json({ ok: true, codes });
  })
  .post('/recovery-codes', async (c) => {
    await careful(c);
    if (!c.get('user').passkeyOnly) throw new Problem(409, 'not_needed', 'Recovery codes are only needed when your account is set to passkeys only.');
    const { codes, statements } = await replaceRecoveryCodes(c);
    await run(c, [...statements, ...await auditMe(c, 'me.recovery_new')]);
    warn(c, 'New recovery codes were made for your account', 'The recovery codes you had before no longer work.');
    return c.json({ codes });
  })

  .post('/sessions/end-others', async (c) => {
    await c.get('db').delete(t.sessions).where(and(eq(t.sessions.userId, c.get('user').id), ne(t.sessions.id, c.get('session').id)));
    return c.json({ ok: true });
  })
  .delete('/sessions/:id', async (c) => {
    await c.get('db').delete(t.sessions).where(and(eq(t.sessions.id, c.req.param('id')), eq(t.sessions.userId, c.get('user').id)));
    return c.json({ ok: true });
  })

  .post('/email', async (c) => {
    requireRecent(c);
    const input = await body(c, z.object({ email }));
    await limit(c, 'change-email', c.get('user').id, 5, 60);
    await sendCode(c, input.email, 'change_email', c.get('user').id);
    return c.json({ ok: true });
  })
  .post('/email/verify', async (c) => {
    requireRecent(c);
    const input = await body(c, z.object({ code }), { mayContainCodes: true });
    const address = await useCode(c, input.code, 'change_email', c.get('user').id);
    const before = c.get('user').email;
    await run(c, [c.get('db').update(t.users).set({ email: address }).where(eq(t.users.id, c.get('user').id)), ...await auditMe(c, 'me.email', before)]).catch((error: unknown) => {
      throw turnedDown(error, 'UNIQUE constraint failed: users.email') ? new Problem(409, 'email_taken', 'That address already belongs to another account. Use a different one.') : error;
    });
    c.executionCtx.waitUntil(tryMail(c.env, [{ to: before, subject: 'Your sign-in email address was changed', lines: ['Your account no longer uses this address to sign in.', 'If this wasn’t you, contact us straight away.'], button: { label: 'Contact us', path: '/contact' } }]));
    return c.json({ ok: true });
  });
