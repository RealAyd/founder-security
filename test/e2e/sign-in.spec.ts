import { readFile } from 'node:fs/promises';
import { accessible, codeIn, email, expect, founder, now, passkeyDevice, press, said, someone, test } from './helpers.ts';

test('an emailed code, then a passkey, then nothing but passkeys', async ({ page, context, another }) => {
  test.slow();
  await passkeyDevice(page);
  const me = someone('remi');
  await page.goto('/app/sign-in?next=/app/start');
  await page.getByLabel('Email address').fill(me);
  let after = now();
  await press(page, 'Email me a code');
  await page.getByLabel('8-digit code').fill('11112222');
  await press(page, 'Sign in');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('8-digit code').fill(codeIn(await email(me, after)));
  await press(page, 'Sign in');
  await page.getByRole('textbox', { name: 'Your name' }).fill('Remi Cole');
  await page.getByLabel('Business name').fill('Juniper');
  await press(page, 'Continue');
  await expect(page).toHaveURL(/\/app\/accounts\/add/);

  await page.goto('/app/settings/sign-in');
  await expect(page.getByText('Add a passkey first.')).toBeVisible();
  await press(page, 'Add a passkey');
  await page.getByLabel(/What should we call it/).fill('Work laptop');
  await press(page, 'Continue');
  await said(page, 'Passkey added');
  await press(page, 'Accept only passkeys');
  await press(page, 'Yes, only passkeys');
  await expect(page.getByRole('heading', { name: 'Save these ten codes now' })).toBeFocused();
  const codes = await page.locator('.codes li').allInnerTexts();
  expect(new Set(codes).size).toBe(10);
  const saved = page.waitForEvent('download');
  await press(page, 'Download them');
  const kept = await readFile(await (await saved).path(), 'utf8');
  for (const code of codes) expect(kept).toContain(code);
  await press(page, 'I’ve saved them');
  await expect(page.locator('.codes')).toHaveCount(0);

  // On another computer, the email says that codes are off. A recovery code gets in, once.
  const elsewhere = await another();
  const other = await elsewhere.newPage();
  await other.goto('/app/sign-in');
  after = now();
  await other.getByLabel('Email address').fill(me);
  await press(other, 'Email me a code');
  expect(await email(me, after)).not.toMatch(/\d{4} \d{4}/);
  const useCode = async () => {
    await other.goto('/app/sign-in');
    await press(other, 'I’ve lost my passkey');
    await other.getByLabel('Email address').fill(me);
    await other.getByLabel('Recovery code').fill(codes[0]!.toUpperCase());
    await press(other, 'Sign in');
  };
  await useCode();
  await expect(other).toHaveURL(/\/app$/);

  // The first computer can see that, and put a stop to it.
  await page.reload();
  await expect(page.getByText('You have 9 recovery codes left.')).toBeVisible();
  await press(page, 'Sign out everywhere else');
  await said(page, 'Signed out everywhere else');
  await other.reload();
  await expect(other).toHaveURL(/\/app\/sign-in/);
  await useCode();
  await expect(other.getByRole('alert')).toBeVisible();

  await press(page, 'Sign out');
  await expect(page).toHaveURL(/sign-in/);
  await press(page, 'Use a passkey');
  await expect(page).toHaveURL(/\/app$/);

  // The last passkey can't be removed while it's the only way in.
  await page.goto('/app/settings/sign-in');
  await press(page, 'Remove Work laptop');
  await press(page, 'Remove it');
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await press(page, 'Cancel');
  await press(page, 'Allow emailed codes again');
  await press(page, 'Allow emailed codes');
  await said(page, 'Emailed codes work again');
  expect(await context.cookies()).toEqual([expect.objectContaining({ httpOnly: true, sameSite: 'Lax' })]);
});

test('somebody who signed in a while ago proves it’s them, and then carries on where they were', async ({ page, context }) => {
  const f = await founder(context);
  await passkeyDevice(page);
  // The server starts asking 15 minutes after somebody signs in. Here it seems to ask straight away, so the test doesn't have to wait.
  let stale = true;
  const refusal = { status: 403, json: { error: { code: 'confirm_identity', message: 'Confirm it’s you before you continue.' } } };
  await page.route(/\/api\/b\/\w+\/(invites|export)$/, (route) => (stale ? route.fulfill(refusal) : route.continue()));
  const box = page.getByRole('dialog', { name: 'Confirm it’s you' });

  await page.goto('/app/settings/team');
  await press(page, 'Invite someone');
  await page.getByLabel('Their email address').fill(someone('kit'));
  await page.getByRole('radio', { name: /^Administrator/ }).check();
  await press(page, 'Send the invitation');
  await accessible(page);
  await box.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('Nothing was changed, because you didn’t confirm it’s you.')).toBeVisible();
  await press(page, 'Send the invitation');
  const after = now();
  await box.getByRole('button', { name: 'Email me a code' }).click();
  await box.getByLabel('8-digit code').fill(codeIn(await email(f.email, after)));
  stale = false;
  await box.getByRole('button', { name: 'Confirm' }).click();
  await said(page, 'Invitation sent');
  expect((await f.workspace()).invites).toMatchObject([{ role: 'admin' }]);

  // With a passkey, there's no email to wait for.
  await page.goto('/app/settings/sign-in');
  await press(page, 'Add a passkey');
  await press(page, 'Continue');
  await said(page, 'Passkey added');
  await page.goto('/app/settings/privacy');
  stale = true;
  const copy = page.waitForEvent('download');
  await press(page, 'Download everything');
  await expect(box).toBeVisible();
  stale = false;
  await box.getByRole('button', { name: 'Use a passkey' }).click();
  await copy;
});

test('changing your name, your email address and which emails you get', async ({ page, context }) => {
  const f = await founder(context, { yourName: 'Remi Cole' });
  await page.goto('/app/settings/sign-in');
  await press(page, 'Change your name');
  await page.getByRole('dialog').getByLabel('Your name').fill('Remi A. Cole');
  await press(page, 'Save');
  await said(page, 'Saved');
  await press(page, 'Change your email address');
  const next = someone('new');
  const after = now();
  await page.getByLabel('New email address').fill(next);
  await press(page, 'Send a code there');
  await page.getByLabel('8-digit code').fill(codeIn(await email(next, after)));
  await press(page, 'Change my email address');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(next)).toBeVisible();
  // The old address is told, in case it wasn't them.
  await email(f.email, after);
  const reminders = page.getByLabel(/Email me when something needs attention/);
  await reminders.check();
  await said(page, 'Saved');
  await page.reload();
  await expect(reminders).toBeChecked();
});

test('letting support look, taking a copy, and deleting it all', async ({ page, context, another }) => {
  const f = await founder(context, { name: 'Juniper' });
  await page.goto('/app/settings/privacy');
  const staff = await (await another('admin')).newPage();
  await staff.goto(`/app/staff/customers/${f.id}/records`);
  await expect(staff.getByText(/hasn’t|haven’t|not allowed|needs? to/i).first()).toBeVisible();
  await press(page, 'Let support look');
  await page.getByRole('radio', { name: '3 days' }).check();
  await page.getByLabel(/What should they look at/).fill('My Stripe account shows as needing attention');
  await press(page, 'Allow it');
  await said(page, 'Support can look now');
  await staff.reload();
  await expect(staff.getByRole('heading', { level: 1 })).toContainText('Juniper');
  await press(page, 'Stop it now');
  await said(page, 'They can’t look any more');

  // Their look is in the customer's own record, with their name.
  await page.goto('/app/settings/record');
  await expect(page.locator('main')).toContainText('First Administrator');

  await page.goto('/app/settings/privacy');
  const copy = page.waitForEvent('download');
  await press(page, 'Download everything');
  expect(JSON.parse(await readFile(await (await copy).path(), 'utf8'))).toMatchObject({ workspace: { business: { name: 'Juniper' } } });

  // The only owner has to deal with the business before they can go.
  await page.goto('/app/settings/sign-in');
  await press(page, 'Delete my account');
  const box = page.getByRole('dialog');
  await box.getByRole('textbox').fill(f.email);
  await box.getByRole('button', { name: 'Delete my account' }).click();
  await expect(box.getByRole('alert')).toBeVisible();

  await page.goto('/app/settings/privacy');
  await press(page, 'Delete Juniper');
  await box.getByRole('textbox').fill('juniper');
  await press(page, 'Delete it for good');
  await expect(box.getByText('Type the business name exactly as it’s shown.')).toBeVisible();
  await box.getByRole('textbox').fill('Juniper');
  await press(page, 'Delete it for good');
  await expect(page).toHaveURL(/\/app\/start/);
});
