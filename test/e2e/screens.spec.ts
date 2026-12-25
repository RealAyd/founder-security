import type { BrowserContext, Page } from '@playwright/test';
import type { Workspace } from '../../src/shared/model.ts';
import { accessible, as, codeIn, CONTEXT, email, expect, fits, founder, now, PHONE, press, SAVED, someone, test } from './helpers.ts';

/** Opens a page as a person would find it, on a computer and then on a phone. */
async function look(page: Page, path: string) {
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.loading')).toHaveCount(0);
  await expect(page.locator('h1')).not.toHaveText(/can’t find|went wrong|couldn’t load/i);
  await accessible(page); await fits(page);
  await page.setViewportSize(PHONE);
  await accessible(page); await fits(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await fits(page);
}
const businessOf = async (context: BrowserContext) => {
  const me = await as(context)<{ businesses: { id: string }[] }>('GET', '/me');
  return as(context)<Workspace>('GET', `/b/${me.businesses[0]!.id}/workspace`);
};

test.describe('a business with plenty in it', () => {
  test.use({ storageState: SAVED.owner });
  const FIXED = [
    '', '/plan', '/plan/finished', '/plan/answers', '/approvals', '/websites', '/accounts', '/accounts/projects', '/accounts/add', '/accounts/add?kind=hosting', '/accounts/check', '/accounts/import', '/accounts/new', '/protection',
    '/credentials', '/credentials/new', '/credentials/vault', '/people', '/people/reviews', '/recovery', '/help', '/help/new', '/help/findings', '/reports', '/assistant', '/notifications',
    '/settings', '/settings/team', '/settings/billing', '/settings/privacy', '/settings/record', '/settings/sign-in', '/start', '/personal',
  ];
  for (const path of FIXED) test(`/app${path}`, ({ page }) => look(page, `/app${path}`));
  for (const id of ['action-plan', 'ownership', 'recovery', 'emergency', 'handover', 'progress']) test(`/app/reports/${id}`, ({ page }) => look(page, `/app/reports/${id}`));

  test('one account, person, credential and request', async ({ page, context }) => {
    test.slow();
    const ws = await businessOf(context);
    const account = ws.assets.find((a) => a.name === 'Supabase')!.id;
    const person = ws.people.find((p) => p.name === 'Sam Whitlock')!.id;
    const credential = ws.credentials[0]!.id;
    for (const path of [`websites/${ws.websites[0]!.id}`, `accounts/${account}`, `accounts/${account}/edit`, `protection/${account}`, `people/${person}`, `people/${person}/offboarding`, `credentials/${credential}`, `credentials/${credential}/edit`, `help/${ws.requests[0]!.id}`]) await look(page, `/app/${path}`);
  });
  test('something that isn’t there', async ({ page }) => {
    await page.goto('/app/accounts/ast_00000000000000000000');
    await expect(page.locator('h1')).toHaveText(/can’t find/);
    await accessible(page);
    await page.goto('/app/nothing-here');
    await expect(page.locator('h1')).toHaveText(/can’t find/);
    await accessible(page);
  });
});

test('a business on its first day', async ({ page, context }) => {
  test.slow();
  await founder(context);
  for (const path of ['', '/plan', '/plan/finished', '/approvals', '/websites', '/accounts', '/accounts/projects', '/accounts/check', '/protection', '/credentials', '/people', '/people/reviews', '/recovery', '/help', '/help/findings', '/reports', '/reports/handover', '/notifications']) await look(page, `/app${path}`);
});

test('a very long name and email address fit on a phone', async ({ page, context }) => {
  test.slow();
  const name = 'Wilhelminamontgomeryokonkwofitzwilliamson Abimbola-Featherstonehaugh';
  const address = someone('wilhelmina.montgomery-okonkwo').replace('@', '@mmmmwwwwharbourandpinebookings.');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/app');
  const after = now();
  await page.getByLabel('Email address').fill(address);
  await press(page, 'Email me a code');
  await page.getByLabel('8-digit code').fill(codeIn(await email(address, after)));
  await fits(page);
  await press(page, 'Sign in');
  await expect(page.getByLabel('8-digit code')).toHaveCount(0);
  await page.goto('/app/personal');
  await expect(page.getByRole('button', { name: `Look up ${address}` })).toBeVisible();
  await fits(page);
  await press(page, `Look up ${address}`);
  await expect(page.getByRole('heading', { name: address })).toBeVisible();
  await fits(page);

  const send = as(context);
  const { id } = await send<{ id: string }>('POST', '/businesses', { name: 'Harbourandpinebookingsinternational', yourName: name, context: CONTEXT, answers: {}, emailReminders: false });
  const person = await send<{ id: string }>('POST', `/b/${id}/people`, { name, kind: 'developer', email: address });
  await send('POST', `/b/${id}/invites`, { email: address.replace('wilhelmina', 'invited'), role: 'viewer' });
  for (const path of ['', '/people', `/people/${person.id}`, `/people/${person.id}/offboarding`, '/settings/team', '/settings/privacy', '/settings/record', '/settings/sign-in']) {
    await page.goto(`/app${path}`);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.loading')).toHaveCount(0);
    await fits(page);
  }
});

test.describe('somebody invited only to help', () => {
  test.use({ storageState: SAVED.helper });
  test('sees their own tasks and nothing else', async ({ page }) => {
    for (const path of ['/app/plan', '/app/plan/finished', '/app/notifications', '/app/personal', '/app/settings/sign-in']) await look(page, path);
    for (const path of ['/app', '/app/approvals', '/app/websites', '/app/accounts', '/app/people', '/app/reports', '/app/settings/billing', '/app/assistant']) {
      await page.goto(path);
      await expect(page.locator('h1')).toHaveText(/Your tasks|You and signing in/);
      await expect(page.getByText('harbourandpine.example')).toHaveCount(0);
    }
  });
});

test.describe('staff', () => {
  test.use({ storageState: SAVED.admin });
  for (const path of ['requests', 'customers', 'enquiries', 'orders', 'incidents', 'incidents/new', 'record', 'team', 'sign-in']) test(`/app/staff/${path}`, ({ page }) => look(page, `/app/staff/${path}`));
  test('one request and one customer, with permission to look', async ({ page, context }) => {
    const send = as(context);
    const { customers } = await send<{ customers: { id: string; name: string; plan: string }[] }>('GET', '/staff/customers?q=harbour');
    const theirs = customers.find((c) => c.plan === 'secure')!.id;
    const { requests } = await send<{ requests: { id: string }[] }>('GET', '/staff/requests');
    for (const path of [`requests/${requests[0]!.id}`, `customers/${theirs}`, `customers/${theirs}/records`]) await look(page, `/app/staff/${path}`);
  });
});

test.describe('signed out', () => {
  for (const path of ['/app/sign-in', '/app/sign-in?next=/app/start', '/app/invite', '/app/invite#not-a-real-invitation']) test(path, ({ page }) => look(page, path));
  test('every page inside asks you to sign in, and remembers where you were going', async ({ page }) => {
    await page.goto('/app/people');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('next')).toBe('/app/people');
  });
});
