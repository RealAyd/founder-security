import type { Page } from '@playwright/test';
import { addRecord, as, changeOutside, cutOff, everySize, expect, founder, joins, NOT_THERE, press, said, signIn, someone, test, underNet } from './helpers.ts';

/* These look at the pretend internet in test/internet.ts. Nothing here touches a real website. */

/** The verdict under the title, once it has stopped looking. */
const verdict = (page: Page) => page.locator('main [role=status]').first();
const found = (page: Page, title: string) => page.locator('.found').filter({ has: page.locator('summary', { hasText: title }) });
const section = (page: Page, title: string | RegExp) => page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: title }) });
/** It may be folded away, so this reads what's in the page and not what's on the screen. */
const code = async (page: Page) => {
  const value = await page.locator('#prove .record code', { hasText: 'founder-security=' }).textContent();
  expect(value).toMatch(/^founder-security=fs-\w{20}$/);
  return value!;
};
const savedHere = (page: Page) => page.evaluate(() => localStorage.getItem('founder-security:website'));

test('a website checked before signing up comes along, is shown to be theirs, and leads on to the rest', async ({ page, context }) => {
  test.slow();
  await page.goto('/website-check');
  await page.getByLabel('Your website’s address').fill('example.com');
  await press(page, 'Check my website');
  await expect(page.getByRole('heading', { level: 1, name: 'We found 13 things to put right' })).toBeVisible();
  const before = await code(page);
  await expect(page.getByRole('link', { name: 'Watch my website, free' })).toHaveAttribute('href', '/app/websites');

  await signIn(context, someone());
  await page.getByRole('link', { name: 'Watch my website, free' }).click();
  await expect(page.getByRole('heading', { name: 'Set up your business' })).toBeVisible();
  await expect(page.getByLabel('Look at example.com every day')).toBeChecked();
  await expect(page.getByLabel('Email me when something needs attention')).toBeChecked();
  await everySize(page);
  await page.getByLabel('Your name').fill('Tolu Adebayo');
  await page.getByLabel('Business name').fill('Harbour & Pine');
  await press(page, 'Continue');
  await page.waitForURL('**/app/websites/web_*');
  await expect(verdict(page)).toContainText('We found 13 things to put right');
  // It's in their account now, so it's gone from this browser. The code they were given still works.
  expect(await savedHere(page)).toBeNull();
  expect(await code(page)).toBe(before);
  await everySize(page);

  await press(page, 'Look for my code');
  await expect(page.locator('.prove > [role=status]')).toContainText(NOT_THERE);
  await addRecord(context, 'example.com', before);
  await press(page, 'Look for my code');
  await expect(verdict(page)).toContainText('We found 35 things to put right');
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('#prove')).toHaveCount(0);
  await expect(page.locator('[data-door=open]')).toHaveCount(6);
  expect(await page.content()).not.toMatch(/sk_live_51|sk-proj-|hunter22/);
  await everySize(page);

  // It doesn't take their word for it.
  const env = found(page, 'Your settings file is open to anyone: /.env');
  await env.locator('summary').click();
  await env.getByRole('button', { name: 'I’ve fixed it, look again' }).click();
  await expect(env.getByRole('status').filter({ hasText: 'it’s still there' })).toBeVisible();
  await everySize(page);
  await env.getByRole('button', { name: 'Leave it as it is' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Leave it as it is' }).click();
  await expect(dialog.getByText('Say why, so you remember later.')).toBeVisible();
  await dialog.getByLabel('Why are you leaving it?').fill('That file is a decoy');
  await dialog.getByRole('button', { name: 'Leave it as it is' }).click();
  await said(page, 'Left as it is');
  await expect(verdict(page)).toContainText('We found 34 things to put right');
  await expect(section(page, 'Left as they are')).toContainText('“That file is a decoy”');
  await everySize(page);
  await press(page, 'Put it back on the list');
  await said(page, 'Back on the list');
  await expect(verdict(page)).toContainText('We found 35 things to put right');

  // The action plan has the serious ones, and sends them back here to finish.
  const copy = found(page, 'A copy of your database can be downloaded: /backup.sql');
  await copy.locator('summary').click();
  await copy.getByRole('link', { name: 'Give it to someone' }).click();
  await page.waitForURL('**/app/plan?task=*');
  const job = page.locator('.tasks > li').filter({ hasText: '/backup.sql' });
  await expect(job.getByRole('button', { name: 'Not needed' })).toHaveCount(0);
  await job.getByRole('link', { name: 'Look again, or leave it as it is' }).click();
  await page.waitForURL('**/app/websites/web_*#prb_*');
  await expect(copy).toHaveAttribute('open', '');
  await expect(copy.locator('summary')).toBeInViewport();

  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Download as a PDF')]);
  expect(file.suggestedFilename()).toMatch(/^website-check-\d{4}-\d\d-\d\d\.pdf$/);

  // The free plan has room for eight of the nine accounts it found.
  await press(page, 'Add 8 accounts to my register');
  await page.waitForURL('**/app/accounts/check');
  await page.goto('/app/websites');
  await expect(page.getByText('The free plan covers one website')).toBeVisible();
  await page.getByRole('link', { name: 'example.com' }).click();
  await expect(page.getByText('1 of them isn’t in your register')).toBeVisible();
  await expect(section(page, /accounts behind it/).getByRole('link', { name: 'Supabase' })).toBeVisible();
  await page.goto('/app');
  await expect(section(page, 'Your website')).toContainText('35 things to put right');
  await expect(section(page, 'Coming up')).toContainText('example.com runs out');
});

test('a website already shown to be theirs doesn’t have to be shown again', async ({ page, context }) => {
  await founder(context);
  await page.goto('/website-check');
  await page.getByLabel('Your website’s address').fill('example.com');
  await press(page, 'Check my website');
  await expect(page.getByRole('heading', { level: 1, name: 'We found 13 things to put right' })).toBeVisible();
  await addRecord(context, 'example.com', await code(page));
  await press(page, 'Look for my code');
  await expect(page.getByRole('heading', { level: 1, name: 'We found 35 things to put right' })).toBeVisible();

  await page.getByRole('link', { name: 'Watch my website, free' }).click();
  await expect(page.getByText('You checked example.com in this browser')).toBeVisible();
  await press(page, 'Add example.com');
  await page.waitForURL('**/app/websites/web_*');
  await expect(verdict(page)).toContainText('We found 35 things to put right');
  await expect(page.locator('#prove')).toHaveCount(0);
  expect(await savedHere(page)).toBeNull();
});

test('somebody who proved one address can have us look at the rest of the domain', async ({ page, context }) => {
  await founder(context);
  await underNet(context, 'studio');
  await page.goto('/app/websites');
  await page.getByLabel('Your website’s address').fill('studio.example.net');
  await press(page, 'Check it');
  await page.waitForURL('**/app/websites/web_*');
  const value = await code(page);
  await underNet(context, 'studio', `<meta name="founder-security" content="${value.split('=')[1]}">`);
  await press(page, 'Look for my code');
  await said(page, 'Found your code');
  const rest = section(page, 'Cover the rest of example.net');
  await expect(rest).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
  await everySize(page);

  await press(page, 'Look for my record');
  await expect(rest.locator('.prove > [role=status]')).toContainText('The record isn’t on your domain yet');
  expect(await rest.locator('code', { hasText: 'founder-security=' }).textContent()).toBe(value);
  await addRecord(context, 'example.net', value);
  await press(page, 'Look for my record');
  await said(page, 'Found your record');
  await expect(rest).toHaveCount(0);
  await expect(section(page, 'Other addresses')).toContainText('staging.example.net');

  await press(page, 'Take it off');
  await expect(page.getByRole('dialog')).toContainText('Take our code off your website or its domain as well');
});

test('a look that goes wrong on our side leaves the others alone, and can be tried again by itself', async ({ page, context }) => {
  await founder(context);
  await underNet(context, 'barn');
  const looks = await cutOff(page, '**/websites/*/check', 'scripts');
  await page.goto('/app/websites');
  await page.getByLabel('Your website’s address').fill('barn.example.net');
  await press(page, 'Check it');
  await page.waitForURL('**/app/websites/web_*');
  await addRecord(context, 'example.net', await code(page));
  await press(page, 'Look for my code');
  const trouble = page.locator('.note.is-error');
  // The public records were read as it was added.
  await expect.poll(() => looks.asked.toSorted()).toEqual(['addresses', 'doors', 'front', 'links', 'scripts']);
  await expect(page.locator('[data-door=waiting]')).toHaveCount(2);
  await expect(trouble).toContainText('Something went wrong on our side.');
  await everySize(page);

  looks.steps = [];
  looks.asked.length = 0;
  await press(page, 'Try again');
  await expect(page.locator('[data-door=waiting]')).toHaveCount(0);
  await expect(trouble).toHaveCount(0);
  expect(looks.asked).toEqual(['scripts', 'data']);
  await expect(page.getByText('We didn’t see a Supabase or Firebase database in your website’s code')).toBeVisible();
});

test('something that’s been fixed is seen to be fixed, and a code that’s gone is noticed', async ({ page, context }) => {
  await founder(context);
  await page.goto('/app/websites');
  const box = page.getByLabel('Your website’s address');
  await box.fill('someone@example.com');
  await press(page, 'Check it');
  await expect(page.locator('.error').first()).toContainText('That’s an email address');
  await box.fill('https://repairs.example.edu/about');
  await press(page, 'Check it');
  await page.waitForURL('**/app/websites/web_*');
  await expect(page.getByRole('heading', { level: 1, name: 'repairs.example.edu' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
  await page.getByText('Add a record to your domain').click();
  await addRecord(context, 'example.edu', await code(page));
  await press(page, 'Look for my code');

  const env = found(page, 'Your settings file is open to anyone: /.env');
  await env.locator('summary').click();
  await changeOutside(context, { pages: { 'repairs.example.edu/.env': null } });
  await env.getByRole('button', { name: 'I’ve fixed it, look again' }).click();
  await said(page, 'Put right');
  await expect(env).toHaveCount(0);
  await expect(page.locator('h1')).toBeFocused();
  await expect(section(page, 'Put right')).toContainText('Your settings file is open to anyone: /.env');
  await everySize(page);

  await changeOutside(context, { names: { 'TXT _founder-security.example.edu': null } });
  await press(page, 'Check again');
  await expect(page.getByText('Your code isn’t on repairs.example.edu any more')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Put your code back' })).toBeVisible();
  await everySize(page);

  await page.getByLabel('Look at repairs.example.edu every day').uncheck();
  await said(page, 'Saved');
  await expect(page.getByText('We don’t look again unless you ask.')).toBeVisible();
  await press(page, 'Take it off');
  await page.getByRole('dialog').getByRole('button', { name: 'Take it off' }).click();
  await page.waitForURL('**/app/websites');
  await expect(page.getByRole('heading', { name: 'Add your website' })).toBeVisible();
});

test('a website that sends people on, and what happens when that changes', async ({ page, context, buy }) => {
  const who = await founder(context);
  await buy(who, 'essentials');
  await page.goto('/app/websites');
  await page.getByLabel('Your website’s address').fill('example.net');
  await press(page, 'Check it');
  await expect(page.getByText('example.net sends people on to example.org, so that’s the one to look at.')).toBeVisible();
  await everySize(page);

  const casino = { status: 302, headers: { location: 'https://casino.example.edu/' } };
  await changeOutside(context, { pages: { 'example.net/': casino, 'http://example.net/': casino } });
  await press(page, 'Check again');
  const away = found(page, 'example.net now sends people to casino.example.edu');
  await away.locator('summary').click();
  await expect(away.getByRole('button', { name: 'Leave it as it is' })).toHaveCount(0);
  await away.getByRole('button', { name: 'That was us' }).click();
  await said(page, 'We’ll remember that');
  await expect(away).toHaveCount(0);
  await expect(section(page, 'Put right')).toContainText('Tolu Adebayo said it was your own change');

  await press(page, 'Add casino.example.edu');
  await expect(page.getByRole('heading', { level: 1, name: 'casino.example.edu' })).toBeVisible();
  await expect(found(page, 'casino.example.edu doesn’t lead anywhere')).toBeVisible();
});

test('somebody who can only look sees what was found, and nothing to press', async ({ page, context, another }) => {
  const who = await founder(await another());
  await who.inside('POST', '/websites', { address: 'example.com' });
  await joins(context, who, { role: 'viewer' });
  await page.goto('/app/websites');
  await expect(page.getByLabel('Your website’s address')).toHaveCount(0);
  await page.getByRole('link', { name: 'example.com' }).click();
  await expect(page.getByText('An owner or administrator can show us it’s yours')).toBeVisible();
  await page.locator('.found summary').first().click();
  await expect(page.locator('main').getByRole('button').filter({ hasNotText: 'Copy' })).toHaveCount(0);
  await expect(page.locator('#prove')).toHaveCount(0);
  await everySize(page);
  // Looking at the page didn't set anything off.
  expect(Object.keys((await as(context)<{ websites: { steps: object }[] }>('GET', `/b/${who.id}/workspace`)).websites[0]!.steps)).toEqual(['records']);
});
