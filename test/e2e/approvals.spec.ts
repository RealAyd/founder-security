import { accessible, email, expect, fits, founder, joins, now, PHONE, press, said, test } from './helpers.ts';

test('asking a co-founder before a big change, and what they say going on record', async ({ page, context, another }) => {
  test.slow();
  const f = await founder(context);
  const { id: domain } = await f.inside('POST', '/assets', { serviceId: 'namecheap', name: 'harbourandpine.example', category: 'domain', owner: 'founder' });

  // On your own there's nobody to ask, so the page says what to do about that.
  await page.goto('/app/approvals');
  await expect(page.getByRole('heading', { name: 'There’s nobody else to ask yet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ask for approval' })).toHaveCount(0);
  await page.goto('/app/approvals/new');
  await expect(page.getByRole('heading', { name: 'Approvals', level: 1 })).toBeVisible();

  const partner = await another();
  const kit = await joins(partner, f, { role: 'admin' });
  await page.goto(`/app/accounts/${domain}`);
  await page.getByRole('link', { name: 'Ask for approval' }).click();
  await expect(page.getByLabel('Which account is it about?')).toHaveValue(domain);
  await press(page, 'Ask for approval');
  await expect(page.getByText('Choose what kind of change it is.')).toBeVisible();
  await expect(page.getByText('Enter what will change.')).toBeVisible();
  await expect(page.getByLabel('What kind of change is it?')).toBeFocused();
  await accessible(page); await fits(page);
  await page.getByLabel('What kind of change is it?').selectOption('Transferring a domain');
  await page.getByLabel('What will change, and why?').fill('Move it from my own account to the company’s on Friday evening.');
  const after = now();
  await press(page, 'Ask for approval');
  await said(page, 'Asked for approval');
  await expect(page.getByRole('heading', { name: 'Waiting for somebody else' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
  await accessible(page); await fits(page);
  expect(await email(kit.email, after)).not.toMatch(/harbour|domain|Friday/i);

  const theirs = await partner.newPage();
  await theirs.setViewportSize(PHONE);
  await theirs.goto('/app');
  await expect(theirs.getByRole('link', { name: 'Transferring a domain (harbourandpine.example)' })).toBeVisible();
  await accessible(theirs); await fits(theirs);
  await press(theirs, /^Menu/);
  await theirs.getByRole('link', { name: /^Approvals.*1/ }).click();
  await expect(theirs.getByText('Move it from my own account to the company’s on Friday evening.')).toBeVisible();
  await accessible(theirs); await fits(theirs);
  await theirs.getByRole('button', { name: /^Turn down/ }).click();
  await theirs.getByRole('dialog').getByRole('button', { name: 'Turn down' }).click();
  await expect(theirs.getByText('Say why, so they know what to change.')).toBeVisible();
  await accessible(theirs); await fits(theirs);
  await press(theirs, 'Cancel');
  await theirs.getByRole('button', { name: /^Approve/ }).click();
  await expect(theirs.getByRole('dialog').getByText('Transferring a domain (harbourandpine.example)')).toBeVisible();
  await theirs.getByLabel('Anything to add?').fill('Fine. Tell me when it’s done.');
  await theirs.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await said(theirs, 'Approved');
  await expect(theirs.getByText('Nothing at the moment.')).toBeVisible();

  await page.reload();
  const answered = page.locator('.tasks > li').filter({ hasText: 'Transferring a domain' });
  await expect(answered.getByText('Approved', { exact: true })).toBeVisible();
  await expect(answered.getByText(`by Kit Marsh (${kit.email})`)).toBeVisible();
  await expect(answered.getByText('“Fine. Tell me when it’s done.”')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Waiting for somebody else' })).toHaveCount(0);
  await accessible(page); await fits(page);
  await page.goto('/app/settings/record');
  await expect(page.getByText('approved: Transferring a domain (harbourandpine.example)')).toBeVisible();
});

test('a request can be withdrawn, and says so when the person asked has left', async ({ page, context, another }) => {
  const f = await founder(context);
  const kit = await joins(await another(), f, { role: 'admin' });
  await f.inside('POST', '/approvals', { kind: 'payments', details: 'Pay out to the new company account.', approverId: kit.id });
  await f.inside('DELETE', `/members/${kit.id}`);
  await page.goto('/app/approvals');
  await expect(page.getByText('Kit Marsh can’t approve things here any more.')).toBeVisible();
  await press(page, /^Withdraw/);
  await press(page, 'Withdraw request');
  await said(page, 'Request withdrawn');
  await expect(page.getByText('Withdrawn', { exact: true })).toBeVisible();
});
