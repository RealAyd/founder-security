import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import * as t from '../db/schema.ts';
import { fingerprint, newLoginCode, newToken, sameText } from './crypto.ts';
import { cookieName, cookieOptions, type Ctx, iso, MINUTE, Problem } from './http.ts';
import { sendMail } from './mail.ts';

const CODE_MINUTES = 10;
const CODE_TRIES = 5;

/* ---------- A short-lived cookie that ties a code or passkey challenge to the browser that asked for it ---------- */

export async function startFlow(c: Ctx): Promise<string> {
  const token = newToken();
  setCookie(c, cookieName(c.env, 'flow'), token, cookieOptions(c.env, CODE_MINUTES * 60));
  return fingerprint(c.env, 'flow', token);
}
export async function currentFlow(c: Ctx): Promise<string> {
  const token = getCookie(c, cookieName(c.env, 'flow'));
  if (!token || token.length > 100) throw new Problem(400, 'start_again', 'That took too long. Start again.');
  return fingerprint(c.env, 'flow', token);
}

/* ---------- Emailed codes ---------- */

export type Purpose = 'sign_in' | 'confirm' | 'change_email' | 'personal_email';
const codeHash = (c: Ctx, purpose: Purpose, flow: string, code: string, userId = '') => fingerprint(c.env, `code:${purpose}:${userId}`, `${flow}:${code}`);

export async function sendCode(c: Ctx, to: string, purpose: Purpose, userId = '') {
  const flowHash = await startFlow(c);
  const code = newLoginCode();
  await c.get('db').insert(t.loginCodes).values({ flowHash, email: to, codeHash: await codeHash(c, purpose, flowHash, code, userId), expiresAt: iso(Date.now() + CODE_MINUTES * MINUTE) });
  const wording = {
    sign_in: ['Your sign-in code', 'Use this code to sign in. It works once, for 10 minutes, in the browser where you asked for it.'],
    confirm: ['Your confirmation code', 'Use this code to confirm it’s you. It works once, for 10 minutes.'],
    change_email: ['Confirm your new email address', 'Use this code to finish changing your email address. It works once, for 10 minutes.'],
    // It could be a stranger who typed this address in, so it says nothing about who they are or what we'd look for.
    personal_email: ['Is this address yours?', 'Somebody’s asked us to look into this email address for them. If that was you, use this code to show it’s yours. It works once, for 10 minutes.'],
  }[purpose];
  await sendMail(c.env, { to, subject: wording[0]!, lines: [wording[1]!], code: `${code.slice(0, 4)} ${code.slice(4)}`, footer: `Never read this code out or send it to anyone, including us. If you didn’t ask for it, you can ignore this email.` });
}

/** Checks a code and uses it up. A wrong code, an expired one and one for another purpose all look the same. */
export async function useCode(c: Ctx, code: string, purpose: Purpose, userId = ''): Promise<string> {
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
export const code = z.string().transform((s) => s.replace(/\D/g, '')).pipe(z.string().regex(/^\d{8}$/, 'Enter the 8 digits from the email.'));
