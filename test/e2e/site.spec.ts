import { readFileSync } from 'node:fs';
import { accessible, email, expect, fits, now, PHONE, press, someone, test } from './helpers.ts';

const PAGES = [
  '/', '/services/founders', '/services/agencies', '/credential-migration', '/pricing', '/sample-report', '/guides', '/contact', '/how-we-protect-you', '/team', '/security', '/privacy', '/terms', '/website-check', '/our-checker', '/personal-check',
  '/check', '/check/developer-departure', '/check/digital-ownership', '/check/launch-readiness', '/check/credential-hygiene',
];

test('the list above holds every public page', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const listed = [...sitemap.matchAll(/<loc>https?:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
  expect(listed.filter((p) => !p.startsWith('/guides/')).sort()).toEqual([...PAGES].sort());
});

for (const path of [...PAGES, '/nothing-here']) {
  test(`${path} can be read on a computer, a phone and a very small screen`, async ({ page }) => {
    const reply = await page.goto(path);
    expect(reply!.status()).toBe(path === '/nothing-here' ? 404 : 200);
    await expect(page.locator('h1')).toBeVisible();
    await accessible(page); await fits(page);
    await page.setViewportSize(PHONE);
    await accessible(page); await fits(page);
    await page.setViewportSize({ width: 320, height: 640 });
    await fits(page);
  });
}

test('no browser keeps the answer when something is missing', async ({ request }) => {
  // A release can add a file a moment after somebody asked for it. If their browser kept “not found”, the page would stay broken for them.
  for (const path of ['/nothing-here', '/assets/not-yet-1a2b3c.js', '/assets/', '/pricing/nothing']) {
    const reply = await request.get(path);
    const { 'cache-control': keep, 'content-security-policy': policy } = reply.headers();
    expect([path, reply.status(), keep]).toEqual([path, 404, 'no-store']);
    expect(policy).toContain("default-src 'none'");
    expect(await reply.text()).toContain('</html>');
  }
  const file = /\/assets\/[^"]+\.js/.exec(await (await request.get('/')).text())![0];
  expect((await request.get(file)).headers()['cache-control']).toContain('immutable');
});

test('every guide opens from the list of guides', async ({ page }) => {
  await page.goto('/guides');
  const guides = await page.locator('main a[href^="/guides/"]').evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href')!))]);
  expect(guides.length).toBeGreaterThan(3);
  await page.setViewportSize(PHONE);
  for (const path of guides) {
    expect((await page.goto(path))!.status(), path).toBe(200);
    await accessible(page); await fits(page);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the website can still be read and used to get around', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await page.getByRole('navigation').first().getByRole('link', { name: 'Pricing' }).click();
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByText('£249').first()).toBeVisible();
  });
  test('a box that can’t work says so', async ({ page }) => {
    for (const path of ['/', '/website-check', '/check']) {
      await page.goto(path);
      await expect(page.locator('main noscript').getByText(/needs JavaScript/), path).toBeVisible();
      await fits(page);
    }
  });
});

test('the menu on a phone opens, and closes with Escape', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  const menu = page.locator('.nav-small');
  await menu.locator('summary').click();
  await expect(menu.getByRole('link', { name: 'Pricing' })).toBeVisible();
  await accessible(page);
  await page.keyboard.press('Escape');
  await expect(menu.getByRole('link', { name: 'Pricing' })).toBeHidden();
  await expect(menu.locator('summary')).toBeFocused();
});

test('an enquiry is sent, but never with a key in it', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) sent.push(r.postData() ?? ''); });
  const who = someone('enquiry');
  await page.goto('/contact?about=consultation');
  await expect(page.locator('[name=kind]:checked')).toHaveValue('consultation');
  await press(page, /^Send/);
  await expect(page.locator('.error:visible').first()).toBeVisible();
  await page.locator('[name=name]').fill('Ada Bello');
  await page.locator('[name=email]').fill(who);
  await page.locator('[name=message]').fill(`My key is ${'sk_live_'}51Habcdefghijklmnopqrstuvwx`);
  await press(page, /^Send/);
  await expect(page.locator('.error:visible')).toContainText(/key/i);
  expect(sent).toEqual([]);
  await page.locator('[name=message]').fill('I built a bookings app with Lovable and would like it reviewed.');
  await press(page, /^Send/);
  await expect(page.locator('#contact-done')).toBeVisible();
  expect(sent).toHaveLength(1);
});

test('the sample report downloads as a real PDF', async ({ page }) => {
  await page.goto('/sample-report');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#sample-pdf').click()]);
  expect(file.suggestedFilename()).toMatch(/^sample-security-action-plan-\d{4}-\d\d-\d\d\.pdf$/);
  expect(readFileSync(await file.path()).subarray(0, 5).toString()).toBe('%PDF-');
});

test('the free check goes from the key rack to a plan, a PDF and an account that remembers the answers', async ({ page }) => {
  await page.goto('/');
  for (const [slot, value] of [['domain', 'yes'], ['hosting', 'no'], ['code', 'yes'], ['payments', 'unsure']]) await page.locator(`[data-slot=${slot}] select`).selectOption(value!);
  await expect(page.locator('#rack-result')).toHaveText('You hold 2 of the 4 you’ve answered. 1 is with someone else. You’re not sure about 1.');
  await page.locator('#rack-go').click();
  await expect(page.getByRole('heading', { name: 'First, a little about what you’ve built' })).toBeVisible();
  await accessible(page);
  await page.getByLabel('It takes payments').check();
  await page.getByLabel('Real customers use it').check();
  await press(page, 'Continue');
  // The four already answered on the rack aren't asked again.
  const said = ['No', 'Yes', 'Not sure'];
  let asked = 0;
  while (await page.locator('.answer').first().isVisible()) {
    const heading = await page.locator('h1').innerText();
    if (!asked) await accessible(page);
    await page.locator('.answer', { hasText: said[asked % 3] }).first().click();
    asked += 1;
    await expect(page.locator('h1')).not.toHaveText(heading);
    await expect(page.locator('h1')).toBeFocused();
  }
  expect(asked).toBeGreaterThan(15);
  await expect(page.getByRole('heading', { name: 'Here’s where you stand' })).toBeVisible();
  await expect(page.getByText('Nobody has tested your application')).toBeVisible();
  await expect(page.getByText('We didn’t ask about developer access')).toBeVisible();
  await accessible(page); await fits(page);
  await page.setViewportSize(PHONE);
  await accessible(page); await fits(page);
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Download my action plan')]);
  expect(readFileSync(await file.path()).subarray(0, 5).toString()).toBe('%PDF-');

  // Nothing has left the browser so far. Making an account brings the answers across, and clears them from here.
  await page.getByRole('link', { name: 'Keep my plan, free' }).click();
  const who = someone();
  const after = now();
  await page.getByLabel('Email address').fill(who);
  await press(page, 'Email me a code');
  await page.getByLabel('8-digit code').fill(/(\d{4} \d{4})/.exec(await email(who, after))![1]!);
  await press(page, 'Sign in');
  await page.getByLabel('Your name').fill('Ada Bello');
  await page.getByLabel('Business name').fill('Fern & Co');
  await expect(page.getByLabel('It takes payments')).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /^Bring across my \d+ answers/ })).toBeChecked();
  await press(page, 'Continue');
  await expect(page.getByRole('heading', { name: 'What does your business run on?' })).toBeVisible();
  await page.goto('/app/plan');
  await expect(page.locator('.tasks > li').nth(5)).toBeVisible();
  await page.goto('/check');
  await expect(page.getByRole('button', { name: 'Start the check' })).toBeVisible();
});

for (const path of PAGES.filter((p) => p.startsWith('/check/'))) {
  test(`${path} can be finished, and the result is still there on coming back`, async ({ page }) => {
    await page.goto(path);
    await press(page, 'Start the check');
    await press(page, 'Continue');
    while (await page.locator('.answer').first().isVisible()) {
      const heading = await page.locator('h1').innerText();
      await page.locator('.answer', { hasText: 'Yes' }).click();
      await expect(page.locator('h1')).not.toHaveText(heading);
    }
    await expect(page.locator('h1')).toBeVisible();
    await accessible(page);
    await page.reload();
    await press(page, 'See my results');
    await expect(page.locator('.standing')).toBeVisible();
  });
}
