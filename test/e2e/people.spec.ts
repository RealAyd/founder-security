import { addDays, dayOf } from '../../src/shared/dates.ts';
import { codeIn, email, expect, founder, joins, now, press, said, someone, test } from './helpers.ts';

const today = dayOf();

test('an access review ends with a task for everything that has to go', async ({ page, context }) => {
  const f = await founder(context);
  const { id: personId } = await f.inside('POST', '/people', { name: 'Brightside Studio', kind: 'agency' });
  for (const name of ['Webflow', 'Google Analytics']) {
    const { id: assetId } = await f.inside('POST', '/assets', { serviceId: null, name, category: 'marketing', owner: 'business' });
    await f.inside('POST', '/access', { personId, assetId, level: 'admin' });
  }
  // With only one due, it's already open.
  await page.goto('/app/people/reviews');
  await press(page, 'Save the review');
  await expect(page.getByText('Decide on this one.').first()).toBeVisible();
  const choice = (name: string) => page.getByRole('group', { name: new RegExp(`^${name}`) });
  await choice('Webflow').getByRole('radio', { name: 'Remove it' }).check();
  await page.getByLabel('Why?').fill('The redesign is finished.');
  await choice('Google Analytics').getByRole('radio', { name: 'Keep it' }).check();
  await press(page, 'Save the review');
  await said(page, 'Review saved');
  await page.goto('/app/plan');
  await expect(page.getByRole('button', { name: /Brightside Studio.*Webflow/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Brightside Studio.*Google Analytics/ })).toHaveCount(0);
});

test('a developer leaves, step by step', async ({ page, context, buy }) => {
  test.slow();
  const f = await founder(context);
  await buy(f, 'essentials');
  const { id: personId } = await f.inside('POST', '/people', { name: 'Sam Whitlock', kind: 'developer' });
  const { id: github } = await f.inside('POST', '/assets', { serviceId: 'github', name: 'GitHub', category: 'code', owner: 'business' });
  await f.inside('POST', '/assets', { serviceId: 'namecheap', name: 'larchlane.example', category: 'domain', owner: 'other', ownerPersonId: personId });
  await f.inside('POST', '/access', { personId, assetId: github, level: 'admin' });

  await page.goto(`/app/people/${personId}`);
  await page.getByRole('link', { name: 'Sam is leaving' }).click();
  await page.getByLabel('Sam’s last day').fill(addDays(today, 14));
  await press(page, 'Make the checklist');
  await said(page, 'Checklist ready');

  // The one that matters most is recorded with what was seen. Asked for isn't the same as done.
  const step = (title: RegExp) => page.locator('.tasks > li', { has: page.getByRole('heading', { name: title }) });
  const remove = step(/GitHub/).first();
  await remove.getByRole('button', { name: /^Done, but not checked/ }).click();
  await said(page, 'Moved to the ones waiting for you');
  await expect(page.getByRole('heading', { name: 'Waiting for you to confirm' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish' })).toHaveCount(0);
  await step(/GitHub/).first().getByRole('button', { name: /^Done and checked/ }).click();
  await page.getByLabel('What did you see?').fill('No longer in the list of people.');
  await press(page, 'Yes, it’s done');
  await said(page, 'Step completed');
  expect((await f.workspace()).access.find((a) => a.assetId === github)?.status).toBe('removed');

  for (;;) {
    const left = page.getByRole('button', { name: /^Not needed/ });
    const count = await left.count();
    if (!count) break;
    await left.first().click();
    await page.getByLabel('Your reason').fill('It doesn’t apply to Sam.');
    await press(page, 'Mark as not needed');
    await expect(left).toHaveCount(count - 1);
  }
  await press(page, 'Finish');
  await said(page, 'Sam’s departure is recorded');
  await page.goto('/app/people');
  await expect(page.getByRole('heading', { name: 'People who have left' })).toBeVisible();
});

test('somebody joins from their email, is given less, and is removed', async ({ page, context, another }) => {
  const f = await founder(context, { name: 'Fern & Co' });
  const kit = someone('kit');
  await page.goto('/app/settings/team');
  await press(page, 'Invite someone');
  await page.getByLabel('Their email address').fill(kit);
  await page.getByRole('radio', { name: /^Administrator/ }).check();
  let after = now();
  await press(page, 'Send the invitation');
  await said(page, 'Invitation sent');
  const link = /\/app\/invite#[\w-]+/.exec(await email(kit, after))![0];

  const theirs = await (await another()).newPage();
  await theirs.goto(link);
  await expect(theirs.getByText('Fern & Co')).toBeVisible();
  await theirs.getByLabel('Email address').fill(kit);
  after = now();
  await press(theirs, 'Email me a code');
  await theirs.getByLabel('8-digit code').fill(codeIn(await email(kit, after)));
  await press(theirs, 'Sign in');
  await theirs.getByRole('textbox', { name: 'Your name' }).fill('Kit Marsh');
  await press(theirs, 'Accept the invitation');
  await expect(theirs).toHaveURL(/\/app$/);
  await theirs.goto('/app/settings/privacy');
  await expect(theirs.getByText('Only an owner can do this.')).toBeVisible();

  await page.reload();
  await press(page, 'Change role of Kit Marsh');
  await page.getByRole('radio', { name: /^Contributor/ }).check();
  await press(page, 'Change role');
  await said(page, 'Role changed');
  await theirs.goto('/app/accounts');
  await expect(theirs.getByRole('heading', { name: 'Your tasks' })).toBeVisible();

  await press(page, 'Remove Kit Marsh');
  await press(page, 'Remove them');
  await said(page, 'Removed');
  await theirs.reload();
  await expect(theirs).toHaveURL(/\/app\/start/);
  expect((await f.workspace()).members).toHaveLength(1);
});

test('a helper’s “done” waits until somebody in charge agrees', async ({ page, context, another }) => {
  const f = await founder(context);
  await f.inside('POST', '/assets', { serviceId: 'supabase', name: 'Supabase', category: 'database', owner: 'business', twoStep: 'off', criticality: 'essential' });
  const helping = await another();
  const kit = await joins(helping, f, { role: 'contributor' });
  const task = (await f.workspace()).tasks.find((t) => t.status === 'open' && t.assetId)!;
  await page.goto('/app/plan');
  await page.getByRole('button', { name: task.title }).click();
  await press(page, 'Give to someone');
  await page.getByRole('dialog').getByRole('combobox').selectOption({ value: kit.id });
  await press(page, 'Save');
  await said(page, 'Saved');

  const theirs = await helping.newPage();
  await theirs.goto('/app/plan');
  await expect(theirs.locator('.tasks > li')).toHaveCount(1);
  await theirs.getByRole('button', { name: task.title }).click();
  await press(theirs, 'It’s done');
  await theirs.getByLabel('What did you do?').fill('Turned on for everyone.');
  await press(theirs, 'Tell them it’s done');
  await said(theirs, 'Sent for confirmation');

  // The task was left open, and it's in the address, so it opens again by itself.
  await page.reload();
  await expect(page.getByText('Turned on for everyone.')).toBeVisible();
  expect((await f.workspace()).tasks.find((t) => t.id === task.id)?.status).toBe('waiting');
  await press(page, 'Yes, it’s done');
  await expect.poll(async () => (await f.workspace()).tasks.find((t) => t.id === task.id)?.status).toBe('done');
});

test('a teammate confirms who holds an account', async ({ page, context, another }) => {
  const f = await founder(context);
  const { id } = await f.inside('POST', '/assets', { name: 'harbour.example', category: 'domain', owner: 'unknown' });
  const helping = await another();
  await joins(helping, f, { role: 'contributor' });
  await page.goto(`/app/accounts/${id}`);
  await press(page, 'Ask who owns it');
  await page.getByLabel('Who should we ask?').selectOption({ label: 'Kit Marsh' });
  await press(page, 'Ask them');
  await said(page, 'We’ve asked them');
  await expect(page.getByText('We’ve asked someone to confirm it')).toBeVisible();

  const theirs = await helping.newPage();
  await theirs.goto('/app/plan');
  await expect(theirs.locator('.tasks > li')).toHaveCount(1);
  await theirs.locator('.tasks > li').getByRole('button').first().click();
  await press(theirs, 'Answer');
  await theirs.getByLabel('Who holds the account?').fill('It’s registered to the company. I looked at the registrar today.');
  await press(theirs, 'Yes, these details are right');
  await expect(theirs.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Confirmed by a team member')).toBeVisible();
  await expect(page.getByText('It’s registered to the company. I looked at the registrar today.')).toBeVisible();
});
