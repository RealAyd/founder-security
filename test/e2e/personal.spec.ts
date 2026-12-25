import type { Page } from '@playwright/test';
import { accessible, changeOutside, codeIn, email, everySize, expect, now, PHONE, press, said, signIn, someone, test } from './helpers.ts';

/* These use the pretend internet in test/internet.ts. No real person, address or company is ever looked up. */

const ticks = (page: Page) => page.evaluate(() => localStorage.getItem('founder-security:personal'));
const drawn = (page: Page, label: string) => page.locator('.window', { hasText: label }).getAttribute('data-drawn');
const open = (page: Page, title: string) => page.locator('summary', { hasText: title }).click();
const tick = (page: Page, title: string) => page.getByRole('checkbox', { name: `Done: ${title}` });
/** The page is there to read before its script has arrived. A press before then does nothing, so these wait as a person would. */
const ready = (page: Page) => expect(tick(page, 'Use a passkey wherever you’re offered one')).toBeEnabled();

test('what somebody types about themselves writes searches and a letter, and never leaves the page', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`));

  await page.goto('/');
  await page.getByRole('link', { name: 'Start my personal check' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'What could a stranger find out about me?' })).toBeVisible();
  await ready(page);
  await page.locator('#who').fill('Zephyrine Quill');
  await press(page, 'Look myself up');
  await expect(page.locator('#step-search > summary')).toBeFocused();
  const tool = page.locator('#step-search .tool');
  await expect(tool.getByLabel('Your name')).toHaveValue('Zephyrine Quill');

  await tool.getByLabel('Where you live now').fill('Marlowe Bay');
  await tool.getByLabel('Your email addresses').fill('zephyrine@example.test\nold.zephyrine@example.test');
  await expect(tool.getByRole('status').first()).toHaveText(/^\d+ searches ready below$/);
  const search = tool.getByRole('link', { name: /^Google ?: Your name, with where you live/ });
  await expect(search).toHaveAttribute('href', 'https://www.google.com/search?q=%22Zephyrine%20Quill%22%20%22Marlowe%20Bay%22');
  // The search engine isn't told where they came from, and can't reach back into this page.
  await expect(search).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(search).toHaveAttribute('target', '_blank');
  await tool.getByLabel('DuckDuckGo').check();
  await expect(tool.getByRole('link', { name: /^DuckDuckGo ?: The address old\.zephyrine@example\.test/ })).toHaveAttribute('href', 'https://duckduckgo.com/?q=%22old.zephyrine%40example.test%22');
  await everySize(page);

  await open(page, 'Ask a website to delete what it shows about you');
  const letter = page.locator('#step-letter .tool');
  await press(page, 'Write the letter');
  await expect(letter.getByLabel('The page that shows it')).toBeFocused();
  await expect(letter.getByText('Choose at least one.')).toBeVisible();
  await accessible(page);
  await letter.getByLabel('The page that shows it').fill('https://people.example/zephyrine-quill');
  await letter.getByLabel('My home address').check();
  // Their name came with them, so there's nothing left to put right. It still waits to be asked.
  await expect(letter.getByRole('heading', { name: 'Your letter' })).toHaveCount(0);
  await press(page, 'Write the letter');
  await expect(letter.getByRole('heading', { name: 'Your letter' })).toBeFocused();
  await expect(letter.getByText('It shows my home address.')).toBeVisible();
  const draft = new URL((await letter.getByRole('link', { name: 'Open it in my email' }).getAttribute('href'))!);
  expect(draft.pathname).toBe('');
  expect(draft.searchParams.get('body')).toMatch(/https:\/\/people\.example\/zephyrine-quill[\s\S]*Article 17[\s\S]*Zephyrine Quill$/);
  await everySize(page);
  await press(page, 'Write another');
  await expect(letter.getByLabel('The page that shows it')).toBeFocused();
  await expect(letter.getByLabel('Your name, as it’s shown there')).toHaveValue('Zephyrine Quill');

  expect(sent.filter((s) => /zephyrine|quill|marlowe/i.test(decodeURIComponent(s)))).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href]))).not.toMatch(/zephyrine|quill|marlowe/i);
});

for (const [path, box, typed, button] of [['/personal-check', 'Your name', 'Zephyrine Quill', 'Look myself up'], ['/website-check', 'Your website’s address', 'example.org', 'Check my website']] as const) {
  test(`on a slow connection, nothing that’s been typed on ${path} is lost`, async ({ page }) => {
    let arrive = () => {};
    const arrived = new Promise<void>((r) => { arrive = r; });
    await page.route(new RegExp(`/assets/${path.slice(1).split('-')[0]}-[^/]+\\.js`), async (route) => { await arrived; await route.continue(); });
    await page.goto(path, { waitUntil: 'commit' });
    const input = page.getByLabel(box, { exact: true }).first();
    await input.fill(typed);
    // They press the button too soon. It can't do anything yet, but it doesn't throw their words away either.
    await press(page, button);
    if (path === '/personal-check') await open(page, 'Turn on two-step sign-in for your email');
    await input.focus();
    await page.keyboard.press('Home');
    arrive();
    if (path === '/personal-check') await expect(tick(page, 'Turn on two-step sign-in for your email')).toBeEnabled(); else await page.waitForLoadState('networkidle');
    await expect(input).toHaveValue(typed);
    await expect(input).toBeFocused();
    await page.keyboard.type('My ');
    await expect(input).toHaveValue(`My ${typed}`);
    expect(new URL(page.url()).search).toBe('');
    if (path === '/personal-check') await expect(page.locator('#step-mailbox-lock')).toHaveAttribute('open', '');
    await input.fill(typed);
    await press(page, button);
    if (path === '/personal-check') await expect(page.locator('#step-search .tool').getByLabel('Your name')).toHaveValue(typed);
    else await expect(page.getByRole('heading', { level: 1, name: 'We didn’t find anything to put right' })).toBeVisible();
  });
}

test('the curtains close as steps are ticked, and only the ticks are remembered', async ({ page }) => {
  await page.goto('/personal-check#phone');
  await expect(tick(page, 'Stop getting sign-in codes by text')).toBeEnabled();
  expect(await drawn(page, 'Your phone number')).toBe('0');
  await tick(page, 'Stop getting sign-in codes by text').check();
  await expect(page.locator('.window', { hasText: 'Your phone number' })).toContainText('1 of 2 done');
  expect(await drawn(page, 'Your phone number')).toBe('2');
  await tick(page, 'Know the signs that your number’s been taken').check();
  await expect(page.locator('.window', { hasText: 'Your phone number' })).toContainText('You’ve been through this');
  expect(await drawn(page, 'Your phone number')).toBe('4');
  await everySize(page);

  await page.reload();
  await expect(tick(page, 'Stop getting sign-in codes by text')).toBeChecked();
  expect(Object.keys(JSON.parse((await ticks(page))!) as object).sort()).toEqual(['codes', 'signs']);
  await tick(page, 'Stop getting sign-in codes by text').uncheck();
  await expect(page.locator('.window', { hasText: 'Your phone number' })).toContainText('1 of 2 done');
  await press(page, 'Clear my ticks');
  await expect(tick(page, 'Know the signs that your number’s been taken')).not.toBeChecked();
  expect(await ticks(page)).toBeNull();
});

test('a company can be looked up without an account', async ({ page }) => {
  await page.goto('/personal-check');
  await open(page, 'See whether a company you’ve used was hacked');
  const tool = page.locator('#step-hacked .tool');
  const look = async (name: string) => { await tool.getByLabel('A company, shop or app you’ve signed up to').fill(name); await tool.getByRole('button', { name: 'Look it up' }).click(); };
  await look('a');
  await expect(tool.getByRole('alert')).toBeVisible();
  await expect(tool.getByLabel('A company, shop or app you’ve signed up to')).toBeFocused();
  await look('petal and post');
  await expect(tool.getByText('Petal and Post (petal-and-post.example) was hacked in or around March 2024.')).toBeVisible();
  // It's only the company they looked for. Nobody has said that they were in it.
  await expect(tool.getByRole('heading', { name: 'If you had an account there' })).toBeVisible();
  await expect(tool.getByRole('link', { name: 'Read about it on Have I Been Pwned' })).toHaveAttribute('href', 'https://haveibeenpwned.com/Breach/PetalandPost');
  await everySize(page);
  await look('A shop nobody has heard of');
  await expect(tool.getByRole('status')).toContainText('That only means nobody’s reported it.');
  await accessible(page);
});

test('somebody with no business has their address looked up, and deals with what turns up', async ({ page, context }) => {
  test.slow();
  const [me, old] = [someone('noor'), someone('noor-old')];
  await changeOutside(context, { had: { [me]: ['Adobe', 'BigPileofPasswords', 'JunkMailList', 'QuietCorner'], [old]: ['Dropbox'] }, profiles: { [old]: { display_name: 'Noor', photo: true } } });

  // They come from the public page, with a step already ticked.
  await page.goto('/personal-check');
  await tick(page, 'See who has your card').check();
  await page.getByRole('link', { name: 'Have mine looked up' }).click();
  let after = now();
  await page.getByLabel('Email address').fill(me);
  await press(page, 'Email me a code');
  await page.getByLabel('8-digit code').fill(codeIn(await email(me, after)));
  await press(page, 'Sign in');
  await expect(page.getByRole('heading', { level: 1, name: 'Personal check' })).toBeVisible();
  await expect(page).toHaveURL(/\/app\/personal$/);
  await everySize(page);
  await press(page, 'Add to my account');
  await said(page, 'Added to your account');
  await expect(tick(page, 'See who has your card')).toBeChecked();
  expect(await ticks(page)).toBeNull();

  // Nothing's looked up until they ask.
  await press(page, `Look up ${me}`);
  const box = page.locator('.mailbox').first();
  await expect(box.getByText('2 to sort out')).toBeVisible();
  await expect(box.getByText('This address was in 3 leaks that we know about.')).toBeVisible();
  await expect(page.getByText('Quiet Corner')).toHaveCount(0);
  await expect(page.locator('.window[data-window=found]')).toContainText('2 things to sort out');
  await expect(page.getByRole('link', { name: /^Personal check/ })).toContainText('2 to sort out');
  await open(page, 'Adobe, October 2013');
  await everySize(page);
  await press(page, 'Mark as sorted: Adobe');
  await expect(page.locator('.window[data-window=found]')).toContainText('1 thing to sort out');
  await open(page, 'Big Pile of Passwords, January 2019');
  await press(page, 'Mark as sorted: Big Pile of Passwords');
  await expect(box.getByText('Nothing left to sort out')).toBeVisible();
  await expect(page.locator('.window[data-window=found]')).toHaveCount(0);

  // Another address has to be shown to be theirs first.
  await press(page, 'Add another address');
  const dialog = page.getByRole('dialog');
  await accessible(page);
  await dialog.getByLabel('Email address').fill(old);
  after = now();
  await dialog.getByRole('button', { name: 'Send a code there' }).click();
  await dialog.getByLabel('8-digit code').fill('11112222');
  await dialog.getByRole('button', { name: 'Look it up' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(page.locator('.mailbox')).toHaveCount(1);
  await dialog.getByLabel('8-digit code').fill(codeIn(await email(old, after)));
  await dialog.getByRole('button', { name: 'Look it up' }).click();
  await expect(page.locator('.mailbox')).toHaveCount(2);
  await expect(page.getByText(/can also see .* on Gravatar/)).toBeVisible();
  await page.getByLabel('Email me when something new turns up').check();
  await said(page, 'Saved');
  await everySize(page);

  // It's all still there next time, and goes when they say so.
  await page.reload();
  await expect(page.locator('.mailbox')).toHaveCount(2);
  await expect(page.getByLabel('Email me when something new turns up')).toBeChecked();
  await page.locator('.mailbox', { hasText: old }).getByRole('button', { name: /^Take it off/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Take it off' }).click();
  await expect(page.locator('.mailbox')).toHaveCount(1);

  // The rest of the app is for businesses. How they sign in, and closing their account, are for anybody.
  await page.getByRole('link', { name: 'You and signing in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'You and signing in' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Delete my account/ })).toBeVisible();
  await everySize(page);
  await page.goto('/app/plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Set up your business' })).toBeVisible();
  await page.getByRole('link', { name: 'Go straight to it' }).click();
  await expect(page.locator('.mailbox')).toHaveCount(1);
});

test('ticks in the app are saved one after another, even when they’re pressed quickly', async ({ page, context }) => {
  await signIn(context, someone('quick'));
  await page.goto('/app/personal');
  for (const title of ['Turn on two-step sign-in for your email', 'Check nobody else is reading it', 'Use a passkey wherever you’re offered one', 'Read your credit reports']) await tick(page, title).check();
  await tick(page, 'Read your credit reports').uncheck();
  await expect(tick(page, 'Read your credit reports')).not.toBeChecked();
  await expect.poll(async () => Object.keys((await (await context.request.get('/api/me/personal')).json() as { steps: object }).steps).sort()).toEqual(['mailbox-lock', 'mailbox-quiet', 'passkeys']);
  await page.reload();
  await expect(tick(page, 'Use a passkey wherever you’re offered one')).toBeChecked();
  await expect(tick(page, 'Read your credit reports')).not.toBeChecked();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the advice can still be read', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/personal-check');
    await open(page, 'Take your name off the open register');
    await expect(page.getByRole('link', { name: /Opt out of the open register/ })).toBeVisible();
    await expect(tick(page, 'Take your name off the open register')).toBeDisabled();
    // It says so at the top. It's only on the page at all when scripts are off.
    await expect(page.locator('noscript .note')).toBeVisible();
  });
});
