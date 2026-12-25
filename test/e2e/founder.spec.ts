import { readFile } from 'node:fs/promises';
import { dayOf } from '../../src/shared/dates.ts';
import { as, CONTEXT, expect, founder, press, said, test } from './helpers.ts';

const today = dayOf();

test('from an empty account to a filled-in register', async ({ page, context }) => {
  await founder(context, { name: 'Larch Lane' });
  await page.goto('/app/accounts/add?first=yes');
  await press(page, 'Lovable, Supabase, GitHub and Stripe');
  await expect(page.locator('.tray')).toContainText('4 chosen.');
  await press(page, 'Add 4 accounts');

  // Each one is asked about in turn. The first is ours and protected, and the second belongs to somebody else.
  await expect(page).toHaveURL(/\/app\/accounts\/check/);
  const first = await page.locator('h1').textContent();
  await page.getByRole('group', { name: 'Whose account is it?' }).getByRole('radio', { name: /^The business/ }).check();
  await page.getByRole('group', { name: 'Is two-step sign-in on?' }).getByRole('radio', { name: 'Yes', exact: true }).check();
  await press(page, 'Save and carry on');
  await expect(page.locator('h1')).not.toHaveText(first!);
  const second = (await page.locator('h1').textContent())!;
  await page.getByRole('group', { name: 'Whose account is it?' }).getByRole('radio', { name: /^Someone else/ }).check();
  await page.getByLabel('Who?').selectOption({ label: 'Someone who isn’t listed' });
  await page.getByLabel('Their name').fill('Sam Whitlock');
  await press(page, 'Save and carry on');
  await expect(page.locator('h1')).not.toHaveText(second);
  for (let left = 2; left; left--) {
    const now = await page.locator('h1').textContent();
    await press(page, 'Skip this one');
    await expect(page.locator('h1')).not.toHaveText(now!);
  }

  // The rack shows whose keys are whose.
  await page.goto('/app');
  await expect(page.getByRole('heading', { name: 'Who holds your keys' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Do these first' })).toBeVisible();
  await expect(page.getByText('Sam Whitlock').first()).toBeVisible();

  // Taking one away takes it off the list, and asks first.
  await page.goto('/app/accounts');
  await page.getByRole('link', { name: second }).first().click();
  await press(page, 'Remove from the register');
  await press(page, 'Remove account');
  await said(page, 'Account removed');
  await expect(page.getByRole('link', { name: second })).toHaveCount(0);
});

test('the free plan has room for eight accounts, and says so before anything is lost', async ({ page, context }) => {
  await founder(context);
  await page.goto('/app/accounts/add');
  const boxes = page.getByRole('checkbox');
  for (let i = 0; i < 9; i++) await boxes.nth(i).check();
  await expect(page.locator('.tray')).toContainText('The free plan has room for');
});

test('tasks can be done, put aside, added, and brought back', async ({ page, context }) => {
  const f = await founder(context);
  await f.inside('POST', '/assets', { serviceId: 'supabase', name: 'Supabase', category: 'database', owner: 'business', twoStep: 'off', criticality: 'essential' });
  await page.goto('/app/plan');
  const tasks = page.locator('.tasks > li');
  await expect(tasks.first()).toBeVisible();

  const open = async (title: string) => { await page.getByRole('button', { name: title }).click(); };
  const [first, second] = [await tasks.nth(0).getByRole('button').first().textContent(), await tasks.nth(1).getByRole('button').first().textContent()] as [string, string];
  await open(first);
  await press(page, 'Mark as done');
  await page.getByLabel(/What did you do\?/).fill('Turned it on with an authenticator app.');
  await press(page, 'Record as done');
  await said(page, 'Recorded');
  await expect(page.getByRole('button', { name: first })).toHaveCount(0);

  await open(second);
  await press(page, 'Not needed');
  await page.getByLabel('Your reason').fill('We closed that account last month.');
  await press(page, 'Mark as not needed');
  await said(page, 'Marked as not needed');

  await press(page, 'Add your own task');
  await page.getByLabel('What needs doing?').fill('Ask the bank who can approve payments');
  await press(page, 'Add task');
  await said(page, 'Task added');
  await expect(page.getByRole('button', { name: 'Ask the bank who can approve payments' })).toBeVisible();

  await page.goto('/app/plan/finished');
  await expect(page.getByText('Turned it on with an authenticator app.')).toBeVisible();
  await expect(page.getByText('We closed that account last month.')).toBeVisible();
  await page.getByRole('button', { name: /Put it back on the plan/ }).first().click();
  await said(page, 'Back on your plan');
});

test('a spreadsheet is read in the browser, and one with passwords in it is refused', async ({ page, context }) => {
  await founder(context);
  await page.goto('/app/accounts/import');
  const sent: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST') sent.push(r.postData() ?? ''); });
  const choose = (name: string, text: string) => page.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

  await choose('logins.csv', 'Name,Username,Password\nStripe,me@example.test,hunter2-but-longer\n');
  await expect(page.getByRole('alert')).toBeVisible();
  expect(sent.join()).not.toContain('hunter2');

  await choose('accounts.csv', 'Name,Website,Favourite colour\nStripe,https://dashboard.stripe.com,Blue\nCabin photo tool,https://photos.example.com,Green\n');
  await expect(page.getByText(/won’t send them/)).toContainText('Favourite colour');
  await press(page, 'Add 2 accounts');
  await expect(page).toHaveURL(/\/app\/accounts\/(check|$)|\/app\/accounts$/);
  expect(sent.join()).toContain('Cabin photo tool');
  expect(sent.join()).not.toContain('Green');
});

test('a leaked key is followed through to the end, without the key itself', async ({ page, context }) => {
  const f = await founder(context);
  await f.inside('POST', '/assets', { serviceId: 'stripe', name: 'Stripe', category: 'payments', owner: 'business' });
  await page.goto('/app/credentials/new');
  await page.getByLabel('What do you call it?').fill(['sk', 'live', '51HxKfC2eZvKYlo2C9y8AbCdEfGh'].join('_'));
  await press(page, 'Add to the list');
  await expect(page.getByText(/looks like/i).first()).toBeVisible();
  await page.getByLabel('What do you call it?').fill('Stripe live key');
  await page.getByLabel('What is it?').selectOption({ index: 1 });
  await page.getByLabel('Which account is it for?').selectOption({ label: 'Stripe' });
  await page.getByRole('group', { name: /Where might there be a copy/ }).getByRole('checkbox').first().check();
  await press(page, 'Add to the list');
  await said(page, 'Added to your list');
  await page.getByRole('button', { name: /^I’ve done this/ }).first().click();
  await said(page, 'Step recorded');
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await said(page, 'Step undone');
});

test('backups and people to call are recorded', async ({ page, context }) => {
  await founder(context);
  await page.goto('/app/recovery');
  await press(page, 'Add a backup');
  await page.getByLabel('What’s backed up?').fill('Bookings database');
  await page.getByLabel('Where are the copies kept?').fill('Supabase daily backups');
  await page.getByLabel('Newest copy you’ve seen').fill(today);
  await press(page, 'Add backup');
  await said(page, 'Backup added');
  await page.getByRole('button', { name: /^I tested a restore today/ }).click();
  await press(page, 'Yes, it worked');
  await said(page, 'Restore test recorded');
  await press(page, 'Add a contact');
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Kit Marsh');
  await page.getByLabel('When to call them').fill('First call, for anything');
  await page.getByLabel('Phone number or email').fill('+44 7700 900123');
  await press(page, 'Add contact');
  await said(page, 'Contact added');
  await expect(page.getByText('+44 7700 900123')).toBeVisible();
});

test('reports download as a PDF and a spreadsheet, and the paid ones say what they cost', async ({ page, context, buy }) => {
  const f = await founder(context);
  await f.inside('POST', '/assets', { serviceId: 'stripe', name: '=Stripe', category: 'payments', owner: 'business' });
  await page.goto('/app/reports/ownership');
  await expect(page.getByText('This comes with Founder Essentials')).toBeVisible();

  await buy(f, 'essentials');
  await page.reload();
  const pdf = page.waitForEvent('download');
  await press(page, 'Download PDF');
  expect((await pdf).suggestedFilename()).toBe(`digital-ownership-register-${today}.pdf`);
  expect((await readFile(await (await pdf).path())).subarray(0, 5).toString()).toBe('%PDF-');

  await page.goto('/app/reports');
  const csv = page.waitForEvent('download');
  await press(page, 'Download your accounts');
  expect((await csv).suggestedFilename()).toBe(`accounts-${today}.csv`);
  // A name that starts like a formula must not run as one when the file is opened.
  const text = await readFile(await (await csv).path(), 'utf8');
  expect(text).toContain('Stripe');
  expect(text).not.toMatch(/(^|,|\n)"?=Stripe/);
});

test('the assistant answers the common questions from the records, without AI', async ({ page, context }) => {
  await founder(context);
  await page.goto('/app/assistant');
  const questions = page.locator('.tasks .unfold');
  await expect(questions.first()).toBeVisible();
  for (let i = 0; i < await questions.count(); i++) {
    await questions.nth(i).click();
    await expect(page.locator('.unfolded')).toBeVisible();
  }
  await expect(page.getByText('Typed questions aren’t switched on yet.')).toBeVisible();
});

test('accounts are grouped into projects, with evidence kept beside them', async ({ page, context }) => {
  const f = await founder(context);
  const { id } = await f.inside('POST', '/assets', { serviceId: 'supabase', name: 'Supabase', category: 'database', owner: 'business' });
  await page.goto('/app/accounts/projects');
  await press(page, 'Add a project');
  await page.getByLabel('Name', { exact: true }).fill('Bookings app');
  await page.getByLabel('Web address').fill('https://bookings.example.com');
  await press(page, 'Add project');
  await said(page, 'Project added');
  await page.goto(`/app/accounts/${id}/edit`);
  await page.getByLabel('Project').selectOption('Bookings app');
  await press(page, 'Save');
  await said(page, 'Saved');
  await page.goto('/app/accounts/projects');
  await expect(page.getByText('Uses Supabase')).toBeVisible();

  await page.getByRole('link', { name: 'Supabase' }).click();
  await expect(page.getByText('Stated by you')).toBeVisible();
  await press(page, 'Add evidence');
  await page.getByLabel('What did you see?').fill('Signed in and saw the company as the account holder.');
  await page.getByRole('dialog').getByRole('button', { name: 'Add evidence' }).click();
  await said(page, 'Evidence added');
  await expect(page.getByText('Evidence recorded')).toBeVisible();
  await press(page, 'Remove this evidence');
  await press(page, 'Remove evidence');
  await said(page, 'Evidence removed');
  await expect(page.getByText('Stated by you')).toBeVisible();

  await page.goto('/app/accounts/projects');
  await press(page, 'Remove Bookings app');
  await press(page, 'Remove project');
  await said(page, 'Project removed');
  expect((await f.workspace()).assets).toMatchObject([{ name: 'Supabase', projectId: null }]);
});

test('two-step sign-in is recorded once it’s on, and so is the password manager', async ({ page, context }) => {
  const f = await founder(context);
  await f.inside('POST', '/assets', { serviceId: 'github', name: 'GitHub', category: 'code', owner: 'business', twoStep: 'off', recovery: 'not_ready', criticality: 'essential' });
  await page.goto('/app/protection');
  await page.getByRole('link', { name: /GitHub/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Protect GitHub' })).toBeVisible();
  await page.getByRole('group', { name: 'Is two-step sign-in on now?' }).getByRole('radio', { name: 'Yes' }).check();
  await page.getByRole('group', { name: 'Could you get back in without your phone?' }).getByRole('radio', { name: 'Yes' }).check();
  await press(page, 'Save');
  await said(page, 'Saved');
  await page.waitForURL(/\/app\/protection$/);
  expect((await f.workspace()).assets).toMatchObject([{ twoStep: 'on', recovery: 'ready' }]);

  await page.goto('/app/credentials/vault');
  await press(page, 'We use Bitwarden');
  await said(page, 'Bitwarden added to your register');
  await expect(page.getByText('You keep passwords in Bitwarden.')).toBeVisible();
});

test('somebody with two businesses sees one at a time', async ({ page, context }) => {
  const f = await founder(context, { name: 'Harbour & Pine' });
  await f.inside('POST', '/assets', { name: 'Harbour’s own domain', category: 'domain' });
  await f.send('POST', '/businesses', { name: 'Second Venture', yourName: 'Tolu Adebayo', context: CONTEXT, answers: {}, emailReminders: false });
  await page.goto('/app/accounts');
  const which = page.getByRole('combobox', { name: 'Business' });
  await which.selectOption('Second Venture');
  await expect(page.getByText('Your register is empty')).toBeVisible();
  await page.reload();
  await expect(which.locator('option:checked')).toHaveText('Second Venture');
  await which.selectOption('Harbour & Pine');
  await expect(page.getByRole('link', { name: 'Harbour’s own domain' })).toBeVisible();
  await expect(page.getByText('1 account. 1 has details to confirm.')).toBeVisible();
});

test('coming back from the payment page waits for the bank, then opens what was bought', async ({ page, context, another }) => {
  const f = await founder(context);
  const { orderId } = await f.inside<{ orderId: string }>('POST', '/orders', { item: 'essentials' });
  await page.goto(`/app/settings/billing?paid=${orderId}`);
  await expect(page.getByText('We’re waiting for the bank to confirm your payment.')).toBeVisible();
  // Nothing in the address counts as payment. Only our own server can say that it arrived.
  expect((await f.workspace()).business.plan).toBe('free');
  await as(await another('admin'))('POST', `/staff/orders/${orderId}/paid`);
  await expect(page.getByText('We’ve received your payment. Thank you.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Founder Essentials', level: 3 })).toBeVisible();
});
