import { env, exports } from 'cloudflare:workers';
import type { Workspace } from '../../src/shared/model.ts';
import { SoftKey } from './authenticator.ts';

export const ORIGIN = 'http://localhost:5173';
export const db = env.DB;

/* ---------- The inbox ---------- */
export type Email = { to: string; subject: string; text: string };
export const inbox: Email[] = [];
export function catchEmail(line: string) {
  const found = /^\n\[local email\] to=(\S+) subject=(".*")\n([\s\S]*)\n\[end of email\]$/.exec(line);
  if (found) inbox.push({ to: found[1]!, subject: JSON.parse(found[2]!) as string, text: found[3]! });
}
export const emailsTo = (to: string) => inbox.filter((m) => m.to === to);
export const lastCode = (to: string) => /Your code: (\d{4}) (\d{4})/.exec(emailsTo(to).at(-1)?.text ?? '')?.slice(1).join('') ?? '';
export const settle = () => new Promise((r) => setTimeout(r, 30));

let n = 0;
export const unique = (prefix = 'person') => `${prefix}-${Date.now().toString(36)}-${(n += 1)}@example.test`;

/* ---------- A browser with its own cookies ---------- */
// oxlint-disable-next-line typescript/no-explicit-any -- replies are checked by each test
export type Reply = { status: number; data: any; headers: Headers };

export class Browser {
  readonly cookies = new Map<string, string>();
  readonly ip = `203.0.113.${(n += 1) % 250}`;
  email = '';
  key: SoftKey | null = null;

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const res = await exports.default.fetch(new Request(`${ORIGIN}${path}`, {
      method,
      headers: {
        ...(method === 'GET' ? {} : { origin: ORIGIN, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }),
        'cf-connecting-ip': this.ip, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...headers,
      },
      body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body ?? {}),
    }));
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...rest] = line.split('; ');
      const [name, value] = pair!.split('=') as [string, string];
      if (rest.some((r) => /^max-age=0$/i.test(r))) this.cookies.delete(name); else this.cookies.set(name, value);
    }
    const text = await res.text();
    let data: unknown = text;
    try { data = JSON.parse(text); } catch { /* some replies are not JSON */ }
    return { status: res.status, data, headers: res.headers };
  }
  get = (path: string) => this.send('GET', path);
  post = (path: string, body?: unknown) => this.send('POST', path, body);
  put = (path: string, body?: unknown) => this.send('PUT', path, body);
  patch = (path: string, body?: unknown) => this.send('PATCH', path, body);
  del = (path: string, body?: unknown) => this.send('DELETE', path, body);

  async signIn(email = unique()) {
    this.email = email;
    await must(this.post('/api/auth/code', { email }));
    await must(this.post('/api/auth/code/verify', { code: lastCode(email) }));
    return this;
  }
  async addPasskey() {
    this.key = await SoftKey.make();
    const { data } = await must(this.post('/api/me/security/passkeys/options'));
    await must(this.post('/api/me/security/passkeys', { response: await this.key.register(data) }));
  }
  async signInWithPasskey() {
    const { data } = await must(this.post('/api/auth/passkey/options'));
    await must(this.post('/api/auth/passkey/verify', { response: await this.key!.sign(data) }));
  }
  /** As if the last proof of identity was a while ago. */
  async becomeStale() {
    await db.prepare(`update sessions set verified_at = '2020-01-01T00:00:00.000Z' where user_id = (select id from users where email = ?)`).bind(this.email).run();
  }
}

/** Fails loudly when a step a test depends on did not work. */
export async function must(reply: Promise<Reply>): Promise<Reply> {
  const r = await reply;
  if (r.status >= 400) throw new Error(`Expected success, got ${r.status}: ${JSON.stringify(r.data)}`);
  return r;
}

export const CONTEXT = { builtBy: 'me', people: ['developer'], live: true, payments: true, mobile: false };

/** One founder with one business. `call` is short for the address of that business. */
export async function founder(options: { plan?: 'free' | 'essentials' | 'secure'; name?: string; email?: string; yourName?: string } = {}) {
  const browser = await new Browser().signIn(options.email ?? unique('founder'));
  const { data } = await must(browser.post('/api/businesses', { name: options.name ?? 'Larkrise', context: CONTEXT, yourName: options.yourName ?? 'Ngozi', emailReminders: true }));
  const bid = data.id as string;
  if (options.plan !== 'free') await db.prepare('update businesses set plan = ? where id = ?').bind(options.plan ?? 'essentials', bid).run();
  return { browser, bid, at: `/api/b/${bid}`, workspace: async () => (await must(browser.get(`/api/b/${bid}/workspace`))).data as Workspace };
}
export type Founder = Awaited<ReturnType<typeof founder>>;

/** Invites someone and has them accept, the way the emails would lead them through it. */
export async function join(owner: Founder, role: 'admin' | 'viewer' | 'contributor', email = unique(role)) {
  await must(owner.browser.post(`${owner.at}/invites`, { email, role }));
  const token = /\/app\/invite#(\S+)/.exec(emailsTo(email).at(-1)!.text)![1]!;
  const browser = await new Browser().signIn(email);
  await must(browser.patch('/api/me', { name: `The ${role}` }));
  await must(browser.post('/api/invitations/accept', { token }));
  return browser;
}

let staffCount = 0;
/** The first member of staff comes from the STAFF_EMAILS secret. The rest are added directly. */
export async function staffMember(role: 'admin' | 'reviewer' | 'support' = 'admin') {
  const browser = await new Browser().signIn(unique(`staff${(staffCount += 1)}`));
  await must(browser.patch('/api/me', { name: `Staff ${role} ${staffCount}` }));
  await db.prepare('insert into staff (user_id, role) select id, ? from users where email = ?').bind(role, browser.email).run();
  await browser.addPasskey();
  await must(browser.post('/api/me/security/passkey-only', { on: true }));
  await browser.signInWithPasskey();
  return browser;
}

export const rows = async <T = Record<string, unknown>>(query: string, ...values: unknown[]) => (await db.prepare(query).bind(...values).all<T>()).results;
