import { as, expect, founder, type Founder, passkeyDevice, press, REVIEWER, said, type Send, signIn, someone, test } from './helpers.ts';

const SCOPE = 'We’ll read the booking rules with you there. We won’t change anything.';
const FINDING = {
  title: 'A guest can open another guest’s booking', service: 'The booking page', severity: 'high', projectId: null, impact: 'Guests could read each other’s names.', description: 'The page doesn’t check who is asking.',
  evidence: 'Signed in as test guest A and opened test guest B’s booking.', recommendation: 'Check who owns the booking.', effort: 'Half a day', limitations: 'Only the web version was looked at.', verification: '',
};
/** Work that has been agreed and started, without going through every screen. */
async function started(f: Founder, reviewer: Send) {
  const { id } = await f.inside('POST', '/requests', { kind: 'handover', details: 'Please look at who can open our bookings.' });
  const move = (to: string) => reviewer('POST', `/staff/requests/${id}/move`, { to });
  await move('scoping');
  await reviewer('PUT', `/staff/requests/${id}`, { scopeText: SCOPE, quotePence: 0, reviewer: REVIEWER, assignedTo: null });
  await move('quoted');
  await f.inside('POST', `/requests/${id}/authorise`, { scopeText: SCOPE, quotePence: 0, permission: true });
  await move('active');
  return id;
}

test('somebody who works here can use it for a business of their own', async ({ page, context, another }) => {
  const who = someone('founder');
  await signIn(context, who);
  await as(await another('admin'))('POST', '/staff/team', { email: who, role: 'support' });
  await page.goto('/app');
  await expect(page.getByRole('heading', { name: 'Protect your own sign-in first' })).toBeVisible();
  await page.getByRole('link', { name: 'Add your own business' }).click();
  await page.getByLabel('Your name').fill('Ada Bello');
  await page.getByLabel('Business name').fill('Fern & Co');
  await press(page, 'Continue');
  await expect(page.getByRole('heading', { name: 'What does your business run on?' })).toBeVisible();
  await page.goto('/app');
  await page.getByRole('link', { name: 'Staff console' }).click();
  await expect(page.getByRole('link', { name: 'Your own business' })).toBeVisible();
});

test('a quote can be taken back, changed and picked up by somebody else', async ({ context, another }) => {
  const f = await founder(context);
  const { id } = await f.inside('POST', '/requests', { kind: 'handover', details: 'Our developer has left.' });
  const reviewing = await another('reviewer');
  const reviewer = as(reviewing);
  await reviewer('POST', `/staff/requests/${id}/move`, { to: 'scoping' });
  await reviewer('PUT', `/staff/requests/${id}`, { scopeText: SCOPE, quotePence: 18_000, reviewer: REVIEWER, assignedTo: null });
  await reviewer('POST', `/staff/requests/${id}/move`, { to: 'quoted' });
  const staff = await reviewing.newPage();
  await staff.goto(`/app/staff/requests/${id}`);
  await press(staff, 'Take it on');
  await said(staff, 'It’s yours');
  await expect(staff.getByText(`Looked after by ${REVIEWER}`)).toBeVisible();
  await press(staff, 'Take the quote back');
  await press(staff, 'Take it back');
  await said(staff, 'Quote taken back');
  await expect(staff.getByLabel('Price in pounds')).toHaveValue('180');
  // The customer had the old quote open. It can't be approved any more.
  await expect(f.inside('POST', `/requests/${id}/authorise`, { scopeText: SCOPE, quotePence: 18_000, permission: true })).rejects.toThrow('409');
});

test('a draft can be deleted, a published finding withdrawn, and a risk accepted then reopened', async ({ page, context, another }) => {
  const f = await founder(context);
  const [writing, checking] = [await another('reviewer'), await another('admin')];
  const id = await started(f, as(writing));
  const { id: draft } = await as(writing)<{ id: string }>('POST', `/staff/requests/${id}/findings`, { ...FINDING, title: 'Not a real problem' });
  const theirs = await writing.newPage();
  await theirs.goto(`/app/staff/requests/${id}/findings/${draft}`);
  await press(theirs, 'Delete the draft');
  await press(theirs, 'Delete it');
  await said(theirs, 'Draft deleted');

  const { id: finding } = await as(writing)<{ id: string }>('POST', `/staff/requests/${id}/findings`, FINDING);
  const second = await checking.newPage();
  await second.goto(`/app/staff/requests/${id}/findings/${finding}`);
  await press(second, 'Publish to the customer');
  await second.getByRole('checkbox', { name: /^I’ve read all of it/ }).check();
  await press(second, 'Publish it');
  await said(second, 'Published');

  await page.goto(`/app/help/findings/${finding}`);
  await press(page, 'Accept the risk instead');
  await page.getByLabel('Why are you accepting it?').fill('We’re closing the booking page next week.');
  await press(page, 'Accept the risk');
  await expect(page.getByText('You’ve accepted this risk.')).toBeVisible();
  await expect(page.getByText('We’re closing the booking page next week.')).toBeVisible();
  await press(page, 'Reopen this finding');
  await press(page, 'Reopen it');
  await expect(page.getByText('You’ve accepted this risk.')).toHaveCount(0);

  await second.reload();
  await press(second, 'Withdraw it');
  await second.getByRole('dialog').getByRole('button', { name: 'Withdraw it' }).click();
  await said(second, 'Withdrawn');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'We can’t find that' })).toBeVisible();
});

test('staff get only the pages their job needs, until the day they leave', async ({ page, context, another }) => {
  const who = someone('support');
  await passkeyDevice(page);
  await (await signIn(context, who))('PATCH', '/me', { name: 'Ade Brook' });
  const admin = await (await another('admin')).newPage();
  await admin.goto('/app/staff/team');
  await press(admin, 'Give someone access');
  await admin.getByLabel('Their email address').fill(who);
  await admin.getByRole('radio', { name: /^Support/ }).check();
  await press(admin, 'Give access');
  await said(admin, 'Access given');
  await expect(admin.getByText('Can’t get in until they').first()).toBeVisible();

  await page.goto('/app/staff');
  await press(page, 'Add a passkey');
  await press(page, 'Continue');
  await said(page, 'Passkey added');
  await press(page, 'Accept only passkeys');
  await press(page, 'Yes, only passkeys');
  await press(page, 'I’ve saved them');
  await press(page, 'Open the staff console');
  const menu = page.getByRole('navigation', { name: 'Main' });
  await expect(menu.getByRole('link', { name: /^Enquiries/ })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Staff access' })).toHaveCount(0);
  await page.goto('/app/staff/team');
  await expect(page.getByText(who)).toHaveCount(0);

  // Support can see how far a review has got, but not what it found.
  const reviewer = as(await another('reviewer'));
  const request = await started(await founder(await another()), reviewer);
  await reviewer('POST', `/staff/requests/${request}/findings`, FINDING);
  await page.goto(`/app/staff/requests/${request}`);
  await expect(page.getByText('1 finding so far, including 1 draft the customer can’t see yet.')).toBeVisible();
  await expect(page.getByText(FINDING.title)).toHaveCount(0);

  await admin.reload();
  await press(admin, 'Change role of Ade Brook');
  await admin.getByRole('radio', { name: /^Reviewer/ }).check();
  await press(admin, 'Change role');
  await said(admin, 'Role changed');
  await page.goto('/app/staff');
  await expect(menu.getByRole('link', { name: /^Work/ })).toBeVisible();
  await expect(menu.getByRole('link', { name: /^Enquiries/ })).toHaveCount(0);
  await page.goto(`/app/staff/requests/${request}`);
  await expect(page.getByText(FINDING.title)).toBeVisible();

  await press(admin, 'Remove Ade Brook');
  await press(admin, 'Remove them');
  await said(admin, 'Removed');
  await page.goto('/app/staff');
  await expect(page.getByRole('heading', { name: 'We can’t find that' })).toBeVisible();
});

test('an incident is written up, with the date the regulator has to be told by', async ({ another }) => {
  const admin = await (await another('admin')).newPage();
  const title = `A shared folder was open to anyone (${someone('incident')})`;
  await admin.goto('/app/staff/incidents/new');
  await admin.getByLabel('What happened, in one line').fill(title);
  await admin.getByRole('radio', { name: /^Critical/ }).check();
  await admin.getByLabel('When did we find out?').fill('2026-12-01T09:30');
  await admin.getByLabel('What we know').fill('A folder of invoices could be opened without signing in.');
  await admin.getByRole('checkbox', { name: /^People’s personal information/ }).check();
  await expect(admin.getByText('Decide by 4 Dec 2026, 09:30.')).toBeVisible();
  await press(admin, 'Save');
  await said(admin, 'Saved');
  await admin.getByRole('link', { name: title }).click();
  await expect(admin.getByLabel('When did we find out?')).toHaveValue('2026-12-01T09:30');
  await admin.getByRole('radio', { name: /^Resolved/ }).check();
  await press(admin, 'Save');
  await said(admin, 'Saved');
});

test('a refund takes back what was bought', async ({ context, another, buy }) => {
  const f = await founder(context);
  await buy(f, 'essentials');
  expect((await f.workspace()).business.plan).toBe('essentials');
  const admin = await (await another('admin')).newPage();
  await admin.goto('/app/staff/orders');
  await admin.getByRole('row').filter({ hasText: f.email }).getByRole('button', { name: /^Record a refund/ }).click();
  await press(admin, 'Yes, it’s been refunded');
  await said(admin, 'Refund recorded');
  expect((await f.workspace()).business.plan).toBe('free');
});
