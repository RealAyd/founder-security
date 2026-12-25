import type { Page } from '@playwright/test';
import { as, expect, founder, press, REVIEWER, said, test } from './helpers.ts';

const SCOPE = 'We’ll go through who holds the domain and the code, with you there. We won’t change anything unless you say so at the time.';

test('from asking for help to finished work, with nothing started before it’s agreed and paid for', async ({ page, context, another }) => {
  test.slow();
  const { email: customer } = await founder(context);
  await page.goto('/app/help/new?kind=handover');
  await page.getByLabel('What’s going on?').fill('Our developer has stopped replying and the domain is in their name.');
  await press(page, 'Send request');
  await said(page, 'Request sent');
  await page.waitForURL(/\/app\/help\/req_\w+$/);
  const request = new URL(page.url()).pathname.split('/').at(-1)!;

  const staff = await (await another('reviewer')).newPage();
  await staff.goto(`/app/staff/requests/${request}`);
  await staff.getByRole('button', { name: 'Start agreeing the scope' }).click();
  await press(staff, 'Start');
  await said(staff, 'Moved on');
  await staff.getByLabel('The scope').fill(SCOPE);
  await staff.getByLabel('Price in pounds').fill('180');
  await staff.getByLabel('Who will do the work').selectOption(REVIEWER);
  await press(staff, 'Save');
  await said(staff, 'Saved');
  await press(staff, 'Send the quote');
  await press(staff, 'Send it');
  await said(staff, 'Quote sent');

  await page.reload();
  await expect(page.getByText(SCOPE)).toBeVisible();
  await press(page, 'Approve this work for £180');
  await expect(page.getByText(/get permission from whoever owns the system first/)).toBeVisible();
  await page.getByRole('checkbox', { name: /^I own the systems/ }).check();
  await press(page, 'Approve this work for £180');
  await said(page, 'Approved');
  await press(page, 'Ask for an invoice');
  await expect(page.getByText('You asked for an invoice for £180')).toBeVisible();
  await expect(page.getByText('Waiting for payment')).toBeVisible();

  // We can start as soon as they've asked for one. From then on it can't be cancelled with a button.
  await staff.reload();
  await press(staff, 'Start the work');
  await press(staff, 'Start');
  await said(staff, 'Started');
  await page.reload();
  await expect(page.getByText('The work is under way.')).toBeVisible();
  await expect(page.getByText('Waiting for payment')).toHaveCount(0);
  await expect(page.getByText('We’ve already started this work')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel this order' })).toHaveCount(0);

  const office = await (await another('admin')).newPage();
  await office.goto('/app/staff/orders');
  await office.getByRole('row').filter({ hasText: customer }).getByRole('button', { name: /^Record the payment from/ }).click();
  await press(office, 'Yes, it’s arrived');
  await said(office, 'Payment recorded');

  await staff.reload();
  await staff.getByLabel('Send them a message').fill('We’ve found the domain. Can you join a call at 3pm?');
  await press(staff, 'Send');
  await said(staff, 'Message sent');
  await page.reload();
  await expect(page.getByText('We’ve found the domain. Can you join a call at 3pm?')).toBeVisible();
  await page.getByLabel('Reply').fill('Yes, I’ll be there.');
  await press(page, 'Send');
  await said(page, 'Message sent');
  await press(staff, 'Mark as delivered');
  await staff.getByRole('dialog').getByRole('button', { name: 'Mark as delivered' }).click();
  await said(staff, 'Delivered');
  await page.reload();
  await expect(page.getByText('The work is finished.')).toBeVisible();
});

test('work that’s called off or refunded doesn’t ask for money again', async ({ page, context, another }) => {
  test.slow();
  const f = await founder(context);
  const [reviewer, admin] = [as(await another('reviewer')), as(await another('admin'))];
  const agreed = async () => {
    const { id } = await f.inside('POST', '/requests', { kind: 'handover', details: 'Please help us move the domain.' });
    await reviewer('POST', `/staff/requests/${id}/move`, { to: 'scoping' });
    await reviewer('PUT', `/staff/requests/${id}`, { scopeText: SCOPE, quotePence: 18000, reviewer: REVIEWER, assignedTo: null });
    await reviewer('POST', `/staff/requests/${id}/move`, { to: 'quoted' });
    await f.inside('POST', `/requests/${id}/authorise`, { scopeText: SCOPE, quotePence: 18000, permission: true });
    return id;
  };
  const over = async (id: string) => {
    await page.goto(`/app/help/${id}`);
    await expect(page.getByText('This request is closed.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What you agreed' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Payment', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ask for an invoice' })).toHaveCount(0);
  };

  // They change their mind before paying, and we close it for them.
  const first = await agreed();
  await f.inside('POST', `/requests/${first}/pay`);
  const staff = await (await another('reviewer')).newPage();
  await staff.goto(`/app/staff/requests/${first}`);
  await press(staff, 'Close without doing it');
  await expect(staff.getByText('The invoice they asked for will be cancelled too.')).toBeVisible();
  await press(staff, 'Close it');
  await said(staff, 'Closed');
  await over(first);
  await page.goto('/app/settings/billing');
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();

  // They pay, and then ask for their money back. While we have it, there's no way to close the work.
  const second = await agreed();
  const { orderId } = await f.inside<{ orderId: string }>('POST', `/requests/${second}/pay`);
  await admin('POST', `/staff/orders/${orderId}/paid`);
  await staff.goto(`/app/staff/requests/${second}`);
  await expect(staff.getByRole('button', { name: 'Start the work' })).toBeVisible();
  await expect(staff.getByRole('button', { name: 'Close without doing it' })).toHaveCount(0);
  await admin('POST', `/staff/orders/${orderId}/refunded`);
  await over(second);
});

test('a finding is checked by a second person, and its fix is checked twice', async ({ page, context, another }) => {
  test.slow();
  const f = await founder(context);
  const { id } = await f.inside('POST', '/requests', { kind: 'handover', details: 'Please look at who can open our bookings.' });
  const [author, checker] = [await another('reviewer'), await another('admin')];
  const move = (to: string) => as(author)('POST', `/staff/requests/${id}/move`, { to });
  await move('scoping');
  await as(author)('PUT', `/staff/requests/${id}`, { scopeText: SCOPE, quotePence: 0, reviewer: REVIEWER, assignedTo: null });
  await move('quoted');
  await f.inside('POST', `/requests/${id}/authorise`, { scopeText: SCOPE, quotePence: 0, permission: true });
  await move('active');

  const TITLE = 'A guest can open another guest’s booking';
  const writing = await author.newPage();
  await writing.goto(`/app/staff/requests/${id}/findings/new`);
  await writing.getByLabel('What’s wrong, in one line').fill(TITLE);
  await writing.getByLabel('What it affects').fill('The booking page');
  await writing.getByRole('radio', { name: /^High/ }).check();
  await writing.getByRole('textbox', { name: 'What’s wrong', exact: true }).fill('The page doesn’t check who is asking.');
  await writing.getByLabel('How we know').fill('Signed in as test guest A and opened test guest B’s booking.');
  await writing.getByLabel('What it could mean').fill('Guests could read each other’s names and phone numbers.');
  await writing.getByLabel('What to do about it').fill('Check who owns the booking in the database rules.');
  await writing.getByLabel('How much work it is').fill('About half a day');
  await writing.getByLabel('What this doesn’t cover').fill('Only the web version was looked at.');
  await press(writing, 'Save as a draft');
  await said(writing, 'Draft saved');
  await writing.waitForURL(/\/findings\/fnd_\w+$/);
  await expect(writing.getByRole('button', { name: 'Publish to the customer' })).toHaveCount(0);
  await page.goto('/app/help/findings');
  await expect(page.getByText('No findings')).toBeVisible();

  const checking = await checker.newPage();
  await checking.goto(writing.url());
  await press(checking, 'Publish to the customer');
  await checking.getByRole('checkbox', { name: /^I’ve read all of it/ }).check();
  await press(checking, 'Publish it');
  await said(checking, 'Published');

  // Each step belongs to one side, and the other can't take it for them.
  const ours = async (label: string, note = '') => {
    await writing.reload();
    await press(writing, label);
    await writing.getByRole('dialog').getByRole('textbox').fill(note);
    await writing.getByRole('dialog').getByRole('button', { name: label }).click();
    await said(writing, 'Moved on');
  };
  const theirs = async (label: string, button: string, note = '') => {
    await page.reload();
    await press(page, label);
    await page.getByRole('dialog').getByRole('textbox').fill(note);
    await press(page, button);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await page.goto('/app/help/findings');
  await page.getByRole('link', { name: TITLE }).click();
  await expect(page.getByText('Our team is doing this now.')).toBeVisible();
  await ours(await firstMove(writing));
  await theirs('Approve the correction', 'Approve it');
  await theirs('The fix is in our test environment', 'Ask for a check', 'https://test.bookings.example.com, with the new rule on the bookings table.');
  await ours(await firstMove(writing), 'Signed in as guest A on the test copy. Guest B’s booking was refused.');
  await theirs(await firstMove(page), 'Yes, it’s live');
  await ours(await firstMove(writing), 'Repeated the same test on the live site. Refused there too.');
  await page.reload();
  await expect(page.getByText('Repeated the same test on the live site. Refused there too.')).toBeVisible();
  expect((await f.workspace()).findings[0]?.status).toBe('verified');
});

/** The button for the next step, whichever it is. */
async function firstMove(page: Page): Promise<string> {
  await page.reload();
  const row = page.locator('main .sect', { has: page.getByRole('heading', { name: /^(Where it’s up to|Getting it fixed)$/ }) }).locator('.row button').first();
  await expect(row).toBeVisible();
  return row.innerText();
}
