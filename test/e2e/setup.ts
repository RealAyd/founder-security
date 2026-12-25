import type { Page } from '@playwright/test';
import { addDays, dayOf } from '../../src/shared/dates.ts';
import { STEP_IDS } from '../../src/shared/watch/types.ts';
import { addRecord, as, expect, founder, joins, passkeyDevice, press, REVIEWER, said, SAVED, signIn, someone, test } from './helpers.ts';

/** Staff get in the only way there is: a name, a passkey, and emailed codes switched off. */
async function enterStaffConsole(page: Page) {
  await page.goto('/app/staff');
  await expect(page.getByRole('heading', { name: 'Protect your own sign-in first' })).toBeVisible();
  await press(page, 'Add a passkey');
  await press(page, 'Continue');
  await said(page, 'Passkey added');
  await press(page, 'Accept only passkeys');
  await press(page, 'Yes, only passkeys');
  await expect(page.getByText('Save these ten codes now')).toBeVisible();
  await press(page, 'I’ve saved them');
  await press(page, 'Open the staff console');
  await expect(page.getByRole('heading', { name: 'Work', level: 1 })).toBeVisible();
}

test('people and a business for the other tests to use', async ({ page, context, another }) => {
  // The first administrator is named in the server's settings. They let the reviewer in.
  await passkeyDevice(page);
  await (await signIn(context, 'staff@example.test'))('PATCH', '/me', { name: 'First Administrator' });
  await enterStaffConsole(page);
  await context.storageState({ path: SAVED.admin });
  const admin = as(context);

  const second = await another();
  const theirs = await second.newPage();
  const address = someone('reviewer');
  await passkeyDevice(theirs);
  await (await signIn(second, address))('PATCH', '/me', { name: REVIEWER });
  await admin('POST', '/staff/team', { email: address, role: 'reviewer' });
  await enterStaffConsole(theirs);
  await second.storageState({ path: SAVED.reviewer });

  // A fictional business with something on every screen.
  const mine = await another();
  const f = await founder(mine);
  const { orderId } = await f.inside<{ orderId: string }>('POST', '/orders', { item: 'secure' });
  await admin('POST', `/staff/orders/${orderId}/paid`);
  const make = async (path: string, body: unknown) => (await f.inside('POST', path, body)).id;
  const today = dayOf();
  const project = await make('/projects', { name: 'Bookings app', kind: 'saas', url: 'https://bookings.example.com', description: 'Lets guests book cabins and pay a deposit.' });
  const sam = await make('/people', { name: 'Sam Whitlock', kind: 'developer', email: 'sam@example.test', endsOn: addDays(today, 9), notes: 'Built the first version.' });
  const agency = await make('/people', { name: 'Brightside Studio', kind: 'agency' });
  const kitAddress = someone('kit');
  const kit = await make('/people', { name: 'Kit Marsh', kind: 'cofounder', email: kitAddress });
  const account = (body: object) => make('/assets', { projectId: project, criticality: 'essential', ...body });
  const domain = await account({ serviceId: 'namecheap', name: 'harbourandpine.example', category: 'domain', owner: 'other', ownerPersonId: sam, twoStep: 'unknown', renewsOn: addDays(today, 21), recoveryContact: 'sam@example.test' });
  const code = await account({ serviceId: 'github', name: 'GitHub', category: 'code', owner: 'founder', twoStep: 'on', recovery: 'not_ready', storage: 'vault' });
  const database = await account({ serviceId: 'supabase', name: 'Supabase', category: 'database', owner: 'business', twoStep: 'off', recovery: 'unknown', storage: 'elsewhere', notes: 'Production and test are separate projects.' });
  const payments = await account({ serviceId: 'stripe', name: 'Stripe', category: 'payments', owner: 'business', twoStep: 'on', recovery: 'ready', storage: 'vault' });
  await account({ serviceId: 'google-workspace', name: 'Google Workspace', category: 'email', owner: 'business', twoStep: 'on', recovery: 'ready', storage: 'vault' });
  await account({ serviceId: 'bitwarden', name: 'Bitwarden', category: 'vault', owner: 'business', twoStep: 'on', recovery: 'ready', storage: 'not_needed' });
  await account({ serviceId: null, name: 'Cabin photo tool', category: 'external', owner: 'unknown', criticality: 'useful' });
  const social = await account({ serviceId: 'meta', name: 'Instagram', category: 'marketing', owner: 'other', ownerPersonId: agency, twoStep: 'unknown', criticality: 'useful' });
  for (const [personId, assetId, level, endsOn] of [[sam, code, 'admin', null], [sam, database, 'admin', null], [sam, domain, 'member', addDays(today, -6)], [kit, payments, 'member', null], [agency, social, 'admin', null]]) await f.inside('POST', '/access', { personId, assetId, level, endsOn });
  await f.inside('POST', '/evidence', { assetId: payments, note: 'Signed in and saw the company as the account holder.', url: '' });
  await make('/credentials', { label: 'Supabase service key', kind: 'api_key', action: 'replace', assetId: database, seenIn: ['ai', 'chat'], duplicate: true, notes: 'Used by the booking form.' });
  await f.inside('POST', '/backups', { what: 'Bookings database', assetId: database, where: 'Supabase daily backups', lastBackupOn: addDays(today, -1), lastRestoreOn: null, everyDays: 180 });
  await f.inside('POST', '/contacts', { name: 'Kit Marsh', purpose: 'First call, for anything', reach: '+44 7700 900123' });
  await f.inside('POST', '/requests', { kind: 'review', projectId: project, scopes: ['signin', 'permissions'], details: 'We want to know that one guest can’t see another guest’s booking.', timing: 'Before March' });
  const website = await make('/websites', { address: 'example.com' });
  await addRecord(mine, 'example.com', `founder-security=${(await f.workspace()).websites[0]!.code}`);
  await f.inside('POST', `/websites/${website}/proof`);
  for (const step of STEP_IDS.slice(1)) await f.inside('POST', `/websites/${website}/check`, { step });
  await f.inside('POST', '/support-access', { days: 1, reason: 'Can you check the ownership list with me?' });

  // Somebody invited only to help, who sees nothing but what they're given.
  const helper = await another();
  const joined = await joins(helper, f, { address: kitAddress, role: 'contributor', personId: kit });
  const task = (await f.workspace()).tasks.find((t) => t.assetId === database && t.status === 'open')!;
  await f.inside('POST', `/tasks/${task.id}/assign`, { assigneeId: joined.id });
  await helper.storageState({ path: SAVED.helper });
  await mine.storageState({ path: SAVED.owner });
});
