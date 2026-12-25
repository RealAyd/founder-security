import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { addRecord, cutOff, everySize, expect, NOT_THERE, press, test, underNet } from './helpers.ts';

/* These look at the pretend internet in test/internet.ts. Nothing here touches a real website. */

type Saved = { host: string; code: string; proof: string | null } | null;
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('founder-security:website') ?? 'null') as Saved);
const check = async (page: Page, address: string) => { await page.getByLabel('Your website’s address').fill(address); await press(page, 'Check my website'); };

test('a website is checked from the home page, shown to be theirs, and then looked at properly', async ({ page, context }) => {
  const asked: { step?: string }[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/website-check')) asked.push(r.postDataJSON() as { step?: string }); });

  await page.goto('/');
  await check(page, 'someone@example.com');
  await expect(page.locator('.home-top .error')).toContainText('That’s an email address');
  await expect(page.getByLabel('Your website’s address')).toBeFocused();
  expect(asked).toEqual([]);

  await check(page, 'https://example.com/about?from=here');
  await expect(page.getByRole('heading', { level: 1, name: 'We found 13 things to put right' })).toBeVisible();
  // The address they typed isn't left behind in the address bar, or in their history.
  expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe('/website-check');
  expect(asked.map((a) => a.step).sort()).toEqual(['front', 'records']);
  await expect(page.locator('[data-door=waiting]')).toHaveCount(5);
  await expect(page.getByText('Your settings file is open')).toHaveCount(0);
  await everySize(page);

  await press(page, 'Look for my code');
  await expect(page.locator('.prove > [role=status]')).toContainText(NOT_THERE);
  await page.getByText('Add a record to your domain').click();
  await page.getByText('Ask the tool that built it', { exact: true }).click();
  await everySize(page);

  // They copy the value from the page, and add it where their domain is kept.
  const value = await page.locator('#prove .record code', { hasText: 'founder-security=' }).innerText();
  expect(value).toBe(`founder-security=${(await saved(page))!.code}`);
  await addRecord(context, 'example.com', value);
  await press(page, 'Look for my code');
  await expect(page.getByRole('heading', { level: 1, name: 'We found 35 things to put right' })).toBeVisible();
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('[data-door=open]')).toHaveCount(6);
  await expect(page.locator('#prove')).toHaveCount(0);
  await expect(page.getByText('Your settings file is open to anyone: /.env')).toBeVisible();
  await expect(page.getByText('Strangers can read your “profiles” table')).toBeVisible();
  // It says what sort of key is showing, and never the key.
  await expect(page.getByText('A Stripe secret key is in the code everybody can read')).toBeVisible();
  expect(await page.content()).not.toMatch(/sk_live_51|sk-proj-|hunter22/);
  expect(JSON.stringify(await saved(page))).not.toMatch(/sk_live_51|sk-proj-|hunter22/);
  await everySize(page);

  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Download my results')]);
  expect(file.suggestedFilename()).toMatch(/^website-check-\d{4}-\d\d-\d\d\.pdf$/);
  expect(readFileSync(await file.path()).subarray(0, 5).toString()).toBe('%PDF-');

  // It's still there when they come back, without looking again.
  asked.length = 0;
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'We found 35 things to put right' })).toBeVisible();
  expect(asked).toEqual([]);
  await press(page, 'Clear this and check another website');
  await expect(page.getByLabel('Your website’s address')).toHaveValue('');
  expect(await saved(page)).toBeNull();
});

test('the code can go in the page instead, and a borrowed address isn’t offered a record it can’t add', async ({ page }) => {
  await page.goto('/website-check');
  await check(page, 'tidy-tiger.lovable.app');
  await expect(page.getByRole('heading', { level: 1, name: /^We (found|didn’t find)/ })).toBeVisible();
  await expect(page.getByText('Add a line to your home page yourself')).toBeVisible();
  await expect(page.getByText('Add a record to your domain')).toHaveCount(0);
});

test('a line on one address covers that one, and a record on the domain covers the rest', async ({ page, context }) => {
  await underNet(context, 'shop');
  await page.goto('/website-check');
  await check(page, 'shop.example.net');
  await expect(page.getByText('The first two cover shop.example.net and nothing else. The third covers everything under example.net.')).toBeVisible();
  const { code } = (await saved(page))!;
  await underNet(context, 'shop', `<meta name="founder-security" content="${code}">`);
  await press(page, 'Look for my code');
  const rest = page.locator('#cover');
  await expect(rest.getByRole('heading', { name: 'Now cover the rest of example.net' })).toBeVisible();
  await expect(page.getByText('staging.example.net')).toHaveCount(0);
  await everySize(page);

  // The line is still there, but that isn't what they're asking about.
  await press(page, 'Look for my record');
  await expect(rest.locator('.prove > [role=status]')).toContainText('The record isn’t on your domain yet');
  await addRecord(context, 'example.net', await rest.locator('code', { hasText: 'founder-security=' }).innerText());
  await press(page, 'Look for my record');
  await expect(page.locator('.founds').getByText('staging.example.net').first()).toBeVisible();
  await expect(rest).toHaveCount(0);
  expect((await saved(page))!.proof).toBe('dns');
});

test('a tidy website is told what that does and doesn’t mean', async ({ page }) => {
  await page.goto('/website-check');
  await check(page, 'example.org');
  await expect(page.getByRole('heading', { level: 1, name: 'We didn’t find anything to put right' })).toBeVisible();
  await expect(page.locator('[data-door=shut]')).toHaveCount(2);
  await expect(page.getByText('Finding nothing isn’t the same as being secure')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/you(’|')re (safe|secure)|is (safe|secure)\b/i);
  await everySize(page);
});

test('an address that can’t be checked goes back to the box, with the reason beside it', async ({ page }) => {
  await page.goto('/website-check');
  const box = page.getByLabel('Your website’s address');
  await check(page, 'exmaple.com');
  await expect(page.locator('#address-error')).toContainText('We can’t find exmaple.com anywhere. Check the spelling.');
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('exmaple.com');
  await everySize(page);
  // Somewhere inside a private network is never asked for.
  for (const inside of ['localhost', '192.168.0.1', 'router.local']) {
    await check(page, inside);
    await expect(page.locator('#address-error')).toBeVisible();
  }
  expect(await saved(page)).toBeNull();

  // The domain is there, and this part of it isn't. That's worth knowing, and may still be a slip.
  await check(page, 'shpo.example.edu');
  await expect(page.getByText('shpo.example.edu doesn’t lead anywhere. Is it spelled right?')).toBeVisible();
  await everySize(page);
  await press(page, 'Change the address');
  await expect(box).toHaveValue('shpo.example.edu');
});

test('if we can’t be reached half way, it says so and can be picked up again', async ({ page }) => {
  await page.goto('/website-check');
  await page.route('**/api/website-check', (r) => (r.request().postDataJSON().step === 'front' ? r.fulfill({ status: 429, json: { error: { code: 'too_many', message: 'That’s a lot of checks from one place. Try again in an hour.' } } }) : r.continue()));
  await check(page, 'example.com');
  await expect(page.locator('.note.is-error')).toContainText('Try again in an hour');
  // What did come back is still there.
  await expect(page.getByText('Your email record tells everyone they may send as you')).toBeVisible();
  await page.unroute('**/api/website-check');
  await press(page, 'Try again');
  await expect(page.getByRole('heading', { level: 1, name: 'We found 13 things to put right' })).toBeVisible();
});

test('a door that goes wrong on our side doesn’t stop the others, and only that one is tried again', async ({ page, context }) => {
  await underNet(context, 'forge');
  const looks = await cutOff(page, '**/api/website-check', 'front');
  const trouble = page.locator('.note.is-error');
  await page.goto('/website-check');
  // Nothing wrong with the half we saw isn't nothing wrong.
  await check(page, 'example.org');
  await expect(page.getByRole('heading', { level: 1, name: 'We didn’t finish looking at example.org' })).toBeVisible();
  await expect(trouble).toContainText('Something went wrong on our side. Try again in a minute.');
  await everySize(page);
  await press(page, 'Clear this and check another website');
  await expect(trouble).toHaveCount(0);

  // They can still show us it's theirs. Then we go on to everything that's missing.
  await check(page, 'forge.example.net');
  await expect(trouble).toBeVisible();
  await addRecord(context, 'example.net', `founder-security=${(await saved(page))!.code}`);
  looks.steps = ['scripts'];
  looks.asked.length = 0;
  await press(page, 'Look for my code');
  await expect.poll(() => looks.asked.toSorted()).toEqual(['addresses', 'doors', 'front', 'links', 'scripts']);
  await expect(page.locator('[data-door=waiting]')).toHaveCount(2);
  await expect(trouble).toBeVisible();
  await everySize(page);

  looks.steps = [];
  looks.asked.length = 0;
  await press(page, 'Try again');
  await expect(page.locator('[data-door=waiting]')).toHaveCount(0);
  await expect(trouble).toHaveCount(0);
  expect(looks.asked).toEqual(['scripts', 'data']);
  // What the code said about the database was passed on.
  await expect(page.getByText('We didn’t see a Supabase or Firebase database in your website’s code')).toBeVisible();
});

test('when the code has gone, it’s there to be put back', async ({ page, context }) => {
  await underNet(context, 'kiln');
  await page.goto('/website-check');
  await check(page, 'kiln.example.net');
  await expect(page.locator('#prove')).toBeVisible();
  const { code } = (await saved(page))!;
  await underNet(context, 'kiln', `<meta name="founder-security" content="${code}">`);
  await press(page, 'Look for my code');
  await expect(page.locator('#cover')).toBeVisible();
  await underNet(context, 'kiln');
  await press(page, 'Look again at everything');
  await expect(page.locator('.note.is-error')).toContainText('Your code isn’t on the website, so we stopped there. Put it back, then try again.');
  await expect(page.locator('#prove')).toContainText(code);
  await everySize(page);
  await underNet(context, 'kiln', `<meta name="founder-security" content="${code}">`);
  await press(page, 'Try again');
  await expect(page.locator('#cover')).toBeVisible();
  await expect(page.locator('.note.is-error')).toHaveCount(0);
});
