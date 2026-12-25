import AxeBuilder from '@axe-core/playwright';
import { test as base, type BrowserContext, expect, type Page } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import type { Workspace } from '../../src/shared/model.ts';

export { expect };
export const PHONE = { width: 390, height: 844 };
const ORIGIN = 'http://localhost:4180';
const LOG = '.cloudflare/browser-tests/server.log';

let n = 0;
/** An address nobody has used yet. */
export const someone = (name = 'founder') => `${name}-${process.pid.toString(36)}${Date.now().toString(36)}${(n += 1)}@example.test`;

/** Each browser comes from an address of its own, as visitors do, so the limits on sign-in stay switched on. */
const address = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;

/** A page may be told "no" by the server, or be cut off (503) by a test that means to. Anything else in the console is a fault, including whatever the security headers block. */
const REFUSAL = /Failed to load resource: the server responded with a status of (?:4\d\d|503)/;
function listen(context: BrowserContext, faults: string[]) {
  context.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !REFUSAL.test(m.text())) faults.push(`${m.page()?.url()}: ${m.text()}`); });
  context.on('weberror', (e) => { faults.push(e.error().message); });
}

/** People signed in once, by setup.ts, for every test to use. */
export const SAVED = { admin: '.cloudflare/browser-tests/admin.json', reviewer: '.cloudflare/browser-tests/reviewer.json', owner: '.cloudflare/browser-tests/owner.json', helper: '.cloudflare/browser-tests/helper.json' };
export const REVIEWER = 'Sefa Tane';

type Extras = {
  /** Another person, on a computer of their own. */
  another: (saved?: keyof typeof SAVED) => Promise<BrowserContext>;
  /** Buys a plan by invoice, and has the administrator record the payment. */
  buy: (who: Founder, item: 'essentials' | 'secure') => Promise<void>;
};
export const test = base.extend<Extras & { faults: string[] }>({
  faults: async ({}, use) => { // oxlint-disable-line eslint/no-empty-pattern -- Playwright needs the braces
    const faults: string[] = [];
    await use(faults);
    expect(faults, 'nothing unexpected in the browser console').toEqual([]);
  },
  extraHTTPHeaders: async ({}, use) => use({ 'cf-connecting-ip': address() }), // oxlint-disable-line eslint/no-empty-pattern
  context: async ({ context, faults }, use) => { listen(context, faults); await use(context); },
  another: async ({ browser, faults, viewport, baseURL }, use) => {
    const open: BrowserContext[] = [];
    await use(async (saved) => {
      const context = await browser.newContext({ viewport, baseURL, extraHTTPHeaders: { 'cf-connecting-ip': address() }, storageState: saved && SAVED[saved] });
      context.setDefaultTimeout(7_000);
      listen(context, faults);
      open.push(context);
      return context;
    });
    await Promise.all(open.map((c) => c.close()));
  },
  buy: async ({ another }, use) => use(async (who, item) => {
    const { orderId } = await who.inside<{ orderId: string }>('POST', '/orders', { item });
    await as(await another('admin'))('POST', `/staff/orders/${orderId}/paid`);
  }),
});

/* ---------- Email ---------- */

export const now = () => statSync(LOG).size;
/** The newest email to somebody, sent since `after`. */
export async function email(to: string, after = 0): Promise<string> {
  let found = '';
  await expect.poll(() => {
    const text = readFileSync(LOG).subarray(after).toString('utf8');
    found = [...text.matchAll(/\[local email\] to=(\S+) (subject=.*\n[\s\S]*?)\n\[end of email\]/g)].filter((m) => m[1] === to).at(-1)?.[2] ?? '';
    return found;
  }, { message: `an email to ${to}`, intervals: [50, 100, 200] }).not.toBe('');
  return found;
}
export const codeIn = (text: string) => /(\d{4}) (\d{4})/.exec(text)!.slice(1).join('');

/* ---------- Getting to a screen quickly ---------- */

export type Send = <T = Record<string, never>>(method: string, path: string, body?: unknown) => Promise<T>;
/** Talks to the server as the person signed in to this browser. */
export const as = (context: BrowserContext): Send => async <T>(method: string, path: string, body: unknown = {}) => {
  const reply = await context.request.fetch(`/api${path}`, { method, headers: { origin: ORIGIN, 'content-type': 'application/json' }, ...(method === 'GET' ? {} : { data: body as object }) });
  if (!reply.ok()) throw new Error(`${method} ${path}: ${reply.status()} ${await reply.text()}`);
  return await reply.json() as T;
};

export async function signIn(context: BrowserContext, who: string) {
  const send = as(context);
  const after = now();
  await send('POST', '/auth/code', { email: who });
  await send('POST', '/auth/code/verify', { code: codeIn(await email(who, after)) });
  return send;
}

export const CONTEXT = { live: true, payments: true, mobile: false, builtBy: 'me' as const, people: ['cofounder', 'developer'] as const };
/** Somebody new with a business, already signed in. */
export async function founder(context: BrowserContext, { name = 'Harbour & Pine', yourName = 'Tolu Adebayo', answers = {}, who = someone() } = {}) {
  const send = await signIn(context, who);
  const { id } = await send<{ id: string }>('POST', '/businesses', { name, yourName, context: CONTEXT, answers, emailReminders: false });
  const workspace = () => send<Workspace>('GET', `/b/${id}/workspace`);
  return { id, email: who, send, workspace, inside: <T = { id: string }>(method: string, path: string, body?: unknown) => send<T>(method, `/b/${id}${path}`, body) };
}

export type Founder = Awaited<ReturnType<typeof founder>>;

/** Somebody joins a business the only way there is: from the link in the email they were sent. */
export async function joins(context: BrowserContext, who: Founder, { address = someone('kit'), role, name = 'Kit Marsh', personId }: { address?: string; role: 'admin' | 'viewer' | 'contributor'; name?: string; personId?: string }) {
  const after = now();
  await who.inside('POST', '/invites', { email: address, role, personId });
  const token = /\/app\/invite#([\w-]+)/.exec(await email(address, after))![1]!;
  const send = await signIn(context, address);
  await send('PATCH', '/me', { name });
  await send('POST', '/invitations/accept', { token });
  return { email: address, send, id: (await who.workspace()).members.find((m) => m.email === address)!.userId };
}

/** A pretend fingerprint reader, so passkeys can be used for real. */
export async function passkeyDevice(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
}

/* ---------- Checks used on every screen ---------- */

/** Finds what a machine can find about accessibility, against WCAG 2.2 AA. */
export async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((node) => node.html.slice(0, 160)).join(' | ')}`), `accessibility of ${page.url()}`).toEqual([]);
}
/** Nothing is wider than the screen. If something is, says what. */
export async function fits(page: Page) {
  const out = await page.evaluate(() => {
    if (document.documentElement.scrollWidth <= document.documentElement.clientWidth) return [];
    return [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).map((e) => `${e.tagName} .${e.className}: ${e.textContent.slice(0, 60)}`).slice(-4);
  });
  expect(out, `too wide at ${page.viewportSize()?.width}px on ${page.url()}`).toEqual([]);
}

/** Both of those, on a computer, a phone and the narrowest phone there is. */
export async function everySize(page: Page) {
  await accessible(page); await fits(page);
  await page.setViewportSize(PHONE); await accessible(page); await fits(page);
  await page.setViewportSize({ width: 320, height: 640 }); await fits(page);
  await page.setViewportSize({ width: 1360, height: 900 });
}

/* ---------- The pretend internet ---------- */

const OUTSIDE = 'http://127.0.0.1:4182';
/** What an owner does at the company that looks after their domain. */
export const addRecord = (context: BrowserContext, domain: string, value: string) => context.request.post(`${OUTSIDE}/add`, { data: { name: `TXT _founder-security.${domain}`, value } });
/** Other tests put codes of their own on example.com, so somebody whose code isn't there may be told that another one is. */
export const NOT_THERE = /your code isn’t there yet|We found a code, but it isn’t this one/;
/** Changes a website or somebody's leaks, or takes part of either away. Only for ones that no other test looks at. */
export const changeOutside = (context: BrowserContext, changes: { names?: Record<string, string[] | null>; pages?: Record<string, object | null>; had?: Record<string, string[] | null>; profiles?: Record<string, object | null> }) => context.request.post(`${OUTSIDE}/set`, { data: changes });

/** One address under example.net, with a test copy beside it that somebody has left open. Each test uses an address of its own. */
export const underNet = (context: BrowserContext, name: string, line = '') => changeOutside(context, {
  names: { [`A ${name}.example.net`]: ['203.0.114.71'], 'A staging.example.net': ['203.0.114.72'] },
  pages: Object.fromEntries([[name, line], ['staging', '']].map(([at, head]) => [`${at}.example.net/`, { type: 'text/html', body: `<!doctype html><html><head><title>Fern Studio</title>${head}</head><body><h1>Fern Studio</h1></body></html>` }])),
});

/** Answers some of the looks the way Cloudflare does when it cuts one of our runs off, with a page of its own. Keeps what was asked for. */
export async function cutOff(page: Page, address: string, ...steps: string[]) {
  const now = { steps, asked: [] as string[] };
  await page.route(address, (r) => {
    const { step } = r.request().postDataJSON() as { step: string };
    now.asked.push(step);
    return now.steps.includes(step) ? r.fulfill({ status: 503, contentType: 'text/html', body: '<h1>Error 1102</h1>' }) : r.continue();
  });
  return now;
}

export const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
/** The short message that appears after something is done. */
export const said = (page: Page, words: string) => expect(page.locator('.said').getByText(words)).toBeVisible();
