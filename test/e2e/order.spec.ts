import type { Page } from '@playwright/test';
import { expect, PHONE, SAVED, test } from './helpers.ts';

/* Where things are, and what they're called: the first thing on a page, the order of the menu, one name for one button, one set of words for how serious something is. */

const OLD_WORDS = /Requires attention|Improvements required|Action needed|Act on it|Good to know|Critical|Do first|Do next/;
const LADDER = ['Urgent', 'High', 'Medium', 'Low'];
/** How far down the page something starts. */
const top = async (page: Page, selector: string) => Math.round((await page.locator(selector).first().evaluate((e) => e.getBoundingClientRect().top + scrollY)));
const words = (page: Page) => page.locator('main').innerText();

test('the home page starts with the box for a website, and has five parts and a last word', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main > section')).toHaveCount(6);
  // The first two things anybody can do are a box to type in and its button. Nothing asks for a choice before them.
  const first = page.locator('main').locator('input, select, button, a.button').first();
  await expect(first).toHaveAttribute('id', 'home-address');
  await expect(page.locator('main > section').first().getByRole('button', { name: 'Check my website' })).toBeVisible();
  await expect(page.locator('main > section').last().getByRole('link', { name: 'Check my website' })).toHaveAttribute('href', '/website-check');
  // The key rack is still there, further down, with the questions it leads to.
  expect(await top(page, '#rack')).toBeGreaterThan(await top(page, '.look-in'));
  await expect(page.locator('.keys').getByRole('link', { name: 'Check my security — Free' })).toHaveAttribute('href', '/check');

  // On a phone the box and its button are on the first screen, and so are the seven doors.
  await page.setViewportSize(PHONE);
  for (const part of ['#home-address', '#home-address-form button', '.home-top .doors >> nth=1']) {
    const box = (await page.locator(part).boundingBox())!;
    expect(box.y + box.height, part).toBeLessThan(PHONE.height);
  }
  await expect(page.locator('.home-top .door')).toHaveCount(7);
  // Their names are still there for somebody who can't see the picture.
  await expect(page.locator('.home-top .door').first()).toContainText('Domain and email records');
  // Six keys take up less than a screen.
  expect((await page.locator('#rack').boundingBox())!.height).toBeLessThan(PHONE.height);
});

test('the button that leads to the questions has one name, wherever it is', async ({ page }) => {
  const names = new Set<string>();
  for (const path of ['/', '/pricing', '/services/founders', '/guides', '/how-we-protect-you', '/sample-report', '/nothing-here']) {
    await page.goto(path);
    // A button, or on the page for a missing address, one of the three places to go next.
    const found = await page.locator(path === '/nothing-here' ? 'main .plain-list a[href="/check"]' : 'main a.button[href="/check"]').allInnerTexts();
    expect(found.length, path).toBeGreaterThan(0);
    for (const name of found) names.add(name);
  }
  expect([...names]).toEqual(['Check my security — Free']);
});

test('after the free check, showing it’s yours is a button, with the reason beside it', async ({ page }) => {
  await page.goto('/website-check');
  await page.getByLabel('Your website’s address').fill('example.org');
  await page.getByRole('button', { name: 'Check my website' }).click();
  const next = page.locator('.next-step');
  await expect(next.getByRole('link', { name: 'Show us it’s yours', exact: true })).toHaveClass(/\bbutton\b/);
  await expect(next).toContainText('Then we’ll try the other five doors.');
  await next.getByRole('link').click();
  await expect(page.locator('#prove')).toBeInViewport();
});

test.describe('in the app', () => {
  test.use({ storageState: SAVED.owner });

  test('the menu is in four groups, with what we look at near the top', async ({ page }) => {
    await page.goto('/app');
    const menu = page.getByRole('navigation', { name: 'Main' });
    await expect(menu.locator('.side-title')).toHaveText(['Today', 'Checks', 'Records', 'Help and reports']);
    expect((await menu.getByRole('link').allInnerTexts()).map((t) => t.split('\n')[0]).slice(0, 5)).toEqual(['Overview', 'Action plan', 'Notifications', 'Websites', 'Personal check']);
    // Each group is a list with a name, for somebody who's listening to it.
    await expect(menu.getByRole('list', { name: 'Checks' }).getByRole('link')).toHaveText([/^Websites/, /^Personal check/]);
    await expect(menu.getByRole('list', { name: 'Records' }).getByRole('link')).toHaveCount(6);

    // It's the same on a phone.
    await page.setViewportSize(PHONE);
    await page.locator('#menu-button').click();
    await expect(menu.locator('.side-title').first()).toBeVisible();
  });

  test('the number beside the action plan is the one its page opens with', async ({ page }) => {
    await page.goto('/app/plan');
    const beside = Number(await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Action plan/ }).locator('.count').evaluate((e) => e.firstChild!.textContent));
    const intro = await page.locator('.page-head .lead, .page-head p').first().innerText();
    const [, urgent = '0'] = /(\d+) urgent/.exec(intro) ?? [];
    const [, high = '0'] = /(\d+) high/.exec(intro) ?? [];
    expect(beside).toBeGreaterThan(0);
    expect(Number(urgent) + Number(high)).toBe(beside);
    // And they're the ones under the first heading, each with its word.
    const firstGroup = page.locator('.sect').filter({ has: page.getByRole('heading', { level: 2, name: /^(Urgent|High)/ }) });
    await expect(firstGroup.locator('.tasks > li')).toHaveCount(beside);
    expect(new Set(await firstGroup.locator('.tasks > li .status').allInnerTexts())).toEqual(new Set(Number(urgent) && Number(high) ? ['Urgent', 'High'] : Number(urgent) ? ['Urgent'] : ['High']));
  });

  test('how serious something is gets said in the same four words on every screen', async ({ page, context }) => {
    const seen = new Set<string>();
    for (const path of ['/app', '/app/plan', '/app/accounts', '/app/websites', '/app/reports/action-plan', '/app/reports/ownership']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('.loading')).toHaveCount(0);
      expect(await words(page), path).not.toMatch(OLD_WORDS);
      for (const w of await page.locator('main .status').allInnerTexts()) seen.add(w.trim());
    }
    for (const word of ['Urgent', 'High', 'Medium']) expect([...seen]).toContain(word);

    // An account says how serious the worst thing on it is, or that there's nothing.
    await page.goto('/app/accounts');
    await expect(page.locator('table.cells tbody tr').first()).toBeVisible();
    const states = await page.locator('table.cells tbody tr td:last-child .status').allInnerTexts();
    expect(states.length).toBeGreaterThan(4);
    for (const s of states) expect([...LADDER, 'In order', 'Details to confirm', 'Left as it is']).toContain(s.trim());
    const rows = page.locator('table.cells tbody tr');
    const supabase = rows.filter({ hasText: 'Supabase' });
    const word = (await supabase.locator('td:last-child .status').innerText()).trim();
    await supabase.getByRole('link', { name: 'Supabase' }).click();
    // The same word on its own page, and on the worst of its tasks.
    await expect(page.locator('.page-title .status, .page-head .status').first()).toHaveText(word);
    await expect(page.locator('.tasks > li .status').first()).toHaveText(word);

    // A website's problems use it too.
    const me = await (await context.request.get('/api/me')).json() as { businesses: { id: string }[] };
    const { websites } = await (await context.request.get(`/api/b/${me.businesses[0]!.id}/workspace`)).json() as { websites: { id: string }[] };
    await page.goto(`/app/websites/${websites[0]!.id}`);
    await expect(page.locator('main [role=status]').first()).toContainText(/are urgent|is urgent|marked high|None of them is urgent/);
    const levels = new Set((await page.locator('.found summary .status').allInnerTexts()).map((t) => t.trim()));
    for (const l of levels) expect(LADDER).toContain(l);
    expect(await words(page)).not.toMatch(OLD_WORDS);
  });

  test('on a phone, all six keys and the first task’s heading fit on the first screen', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/app');
    const slots = page.locator('.band .slot');
    await expect(slots).toHaveCount(6);
    const tops = await slots.evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));
    // Three to a row.
    expect(new Set(tops.slice(0, 3)).size).toBe(1);
    expect(new Set(tops.slice(3)).size).toBe(1);
    expect(tops[3]).toBeGreaterThan(tops[0]!);
    const heading = (await page.getByRole('heading', { name: 'Do these first' }).boundingBox())!;
    expect(heading.y).toBeLessThan(PHONE.height + 60);
  });
});
