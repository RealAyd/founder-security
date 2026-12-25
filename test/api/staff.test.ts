import { afterEach, describe, expect, it } from 'vitest';
import { team } from '../../src/shared/brand.ts';
import { app } from '../../src/worker/index.ts';
import { Browser, db, emailsTo, type Founder, founder, inbox, join, must, rows, settle, staffMember, unique } from './world.ts';

const FINDING = {
  title: 'Customers can read each other’s bookings', service: 'Booking app', description: 'The bookings list does not check who is asking.', evidence: 'Signed in as test user A and saw test user B’s booking.',
  impact: 'A customer could see other customers’ names and phone numbers.', recommendation: 'Check ownership in the database rules.', effort: 'Half a day', severity: 'critical', limitations: 'Only the web app was tested.',
};
const SCOPE = 'We will look at sign-in and permissions in the booking app. We will not look at the mobile app or the hosting account.';
afterEach(() => { team.length = 0; });

async function askForReview(who: Founder) {
  const id = (await must(who.browser.post(`${who.at}/requests`, { kind: 'review', scopes: ['signin', 'permissions'], details: 'Please check who can see bookings.' }))).data.id as string;
  return id;
}
async function activeReview() {
  team.push({ name: 'Test Reviewer', role: 'Reviewer', background: '', qualifications: [] });
  const who = await founder({ plan: 'secure' });
  const reviewer = await staffMember('reviewer');
  const id = await askForReview(who);
  await must(reviewer.post(`/api/staff/requests/${id}/move`, { to: 'scoping' }));
  await must(reviewer.put(`/api/staff/requests/${id}`, { scopeText: SCOPE, quotePence: 49900, reviewer: 'Test Reviewer', assignedTo: null }));
  await must(reviewer.post(`/api/staff/requests/${id}/move`, { to: 'quoted' }));
  await must(who.browser.post(`${who.at}/requests/${id}/authorise`, { scopeText: SCOPE, quotePence: 49900, permission: true }));
  await must(who.browser.post(`${who.at}/requests/${id}/pay`));
  await must(reviewer.post(`/api/staff/requests/${id}/move`, { to: 'active' }));
  return { who, reviewer, id };
}

describe('who can open the staff console', () => {
  const ROUTES = app.routes.filter((r) => r.method !== 'ALL' && r.path.startsWith('/api/staff'));
  const url = (path: string) => path.replace(/:\w+/g, 'none');

  it('nobody but staff, on any route', async () => {
    expect(ROUTES.length).toBeGreaterThan(25);
    const customer = await new Browser().signIn();
    for (const r of ROUTES) {
      expect((await new Browser().send(r.method, url(r.path), {})).status, `${r.method} ${r.path}`).toBe(401);
      expect((await customer.send(r.method, url(r.path), {})).status, `${r.method} ${r.path}`).toBe(404);
    }
  });

  it('only with a passkey, and only once emailed codes are switched off', async () => {
    const b = await new Browser().signIn('staff@example.test');
    expect((await b.get('/api/me')).data.staffRole).toBe('admin');
    expect((await b.get('/api/staff')).data.error.code).toBe('staff_passkey');
    await b.addPasskey();
    await b.signInWithPasskey();
    expect((await b.get('/api/staff')).data.error.code).toBe('staff_passkey_only');
    await must(b.post('/api/me/security/passkey-only', { on: true }));
    // Customers see who wrote to them, and an email address is not a name.
    expect((await b.get('/api/staff')).data.error.code).toBe('staff_name');
    await must(b.patch('/api/me', { name: 'First Administrator' }));
    expect((await b.get('/api/staff')).data.role).toBe('admin');
  });

  it('limits each role to its own work', async () => {
    const reviewer = await staffMember('reviewer');
    const support = await staffMember('support');
    for (const path of ['/customers', '/enquiries', '/orders', '/incidents', '/record', '/team']) expect((await reviewer.get(`/api/staff${path}`)).status, path).toBe(403);
    for (const path of ['/incidents', '/record', '/team']) expect((await support.get(`/api/staff${path}`)).status, path).toBe(403);
    expect((await support.post('/api/staff/findings/none/publish', {})).status).toBe(403);
    expect((await support.get('/api/staff/customers')).status).toBe(200);
  });

  it('lets an administrator add and remove staff, but not themselves', async () => {
    const admin = await staffMember('admin');
    const person = await new Browser().signIn();
    expect((await admin.post('/api/staff/team', { email: unique('nobody'), role: 'support' })).data.error.code).toBe('no_account');
    await must(admin.post('/api/staff/team', { email: person.email, role: 'support' }));
    const { data } = await must(admin.get('/api/staff/team'));
    const added = data.staff.find((s: { email: string }) => s.email === person.email);
    const self = data.staff.find((s: { email: string }) => s.email === admin.email);
    expect((await admin.del(`/api/staff/team/${self.userId}`)).data.error.code).toBe('yourself');
    await must(admin.patch(`/api/staff/team/${added.userId}`, { role: 'reviewer' }));
    await must(admin.del(`/api/staff/team/${added.userId}`));
    expect((await person.get('/api/me')).data.staffRole).toBeNull();
    const record = (await must(admin.get('/api/staff/record'))).data.entries.map((e: { action: string }) => e.action);
    expect(record.slice(0, 3)).toEqual(['staff.remove', 'staff.role', 'staff.add']);
  });
});

describe('looking inside a customer’s workspace', () => {
  it('needs the customer’s permission, ends when they say, and always shows in their record', async () => {
    const who = await founder({ name: 'Private Ltd', plan: 'essentials' });
    await must(who.browser.post(`${who.at}/people`, { name: 'Confidential Sam', kind: 'developer' }));
    const support = await staffMember('support');
    const path = `/api/staff/customers/${who.bid}/workspace`;
    expect((await support.get(path)).data.error.code).toBe('no_permission');

    const card = (await must(support.get(`/api/staff/customers/${who.bid}`))).data;
    expect(JSON.stringify(card)).not.toContain('Confidential Sam');

    await must(who.browser.post(`${who.at}/support-access`, { days: 1, reason: 'Help with my plan' }));
    expect(JSON.stringify((await must(support.get(path))).data)).toContain('Confidential Sam');
    const seen = (await must(who.browser.get(`${who.at}/record`))).data.entries.find((e: { action: string }) => e.action === 'support.view');
    expect(seen).toMatchObject({ staff: true });

    await must(who.browser.del(`${who.at}/support-access`));
    expect((await support.get(path)).status).toBe(403);
    await must(who.browser.post(`${who.at}/support-access`, { days: 7 }));
    await db.prepare(`update support_grants set expires_at = '2020-01-01T00:00:00.000Z' where business_id = ?`).bind(who.bid).run();
    expect((await support.get(path)).status).toBe(403);
  });
});

describe('a paid review from start to finish', () => {
  it('cannot be quoted without a scope, a price and a real named reviewer', async () => {
    const who = await founder();
    const reviewer = await staffMember('reviewer');
    const id = await askForReview(who);
    const move = (to: string) => reviewer.post(`/api/staff/requests/${id}/move`, { to });
    expect((await move('active')).data.error.code).toBe('wrong_step');
    await must(move('scoping'));
    expect((await move('quoted')).data.error.message).toBe('Save what will and won’t be looked at, a price and who will do the work before you send the quote.');
    await must(reviewer.put(`/api/staff/requests/${id}`, { scopeText: `${SCOPE} We’ll re-test within [how long].`, quotePence: 49900, reviewer: 'Someone Invented', assignedTo: null }));
    expect((await move('quoted')).data.error.message).toContain('square brackets');
    await must(reviewer.put(`/api/staff/requests/${id}`, { scopeText: SCOPE, quotePence: 49900, reviewer: 'Someone Invented', assignedTo: null }));
    expect((await move('quoted')).data.error.code).toBe('unknown_reviewer');
    expect((await who.browser.post(`${who.at}/requests/${id}/authorise`, { scopeText: SCOPE, quotePence: 49900, permission: true })).data.error.code).toBe('not_ready');
  });

  it('starts only after an owner approves exactly what was quoted', async () => {
    team.push({ name: 'Test Reviewer', role: 'Reviewer', background: '', qualifications: [] });
    const who = await founder();
    const reviewer = await staffMember('reviewer');
    const id = await askForReview(who);
    const quote = { scopeText: SCOPE, quotePence: 49900, reviewer: 'Test Reviewer', assignedTo: null };
    await must(reviewer.post(`/api/staff/requests/${id}/move`, { to: 'scoping' }));
    await must(reviewer.put(`/api/staff/requests/${id}`, quote));
    await must(reviewer.post(`/api/staff/requests/${id}/move`, { to: 'quoted' }));
    expect((await who.workspace()).tasks.some((t) => t.ruleKey === `request:${id}:quote` && t.status === 'open')).toBe(true);
    expect((await reviewer.put(`/api/staff/requests/${id}`, { ...quote, quotePence: 99900 })).data.error.code).toBe('already_sent');

    const approve = (body: object) => who.browser.post(`${who.at}/requests/${id}/authorise`, { scopeText: SCOPE, quotePence: 49900, permission: true, ...body });
    expect((await approve({ quotePence: 100 })).data.error.code).toBe('changed');
    expect((await approve({ permission: false })).status).toBe(422);
    expect((await reviewer.post(`/api/staff/requests/${id}/findings`, FINDING)).data.error.code).toBe('not_started');
    await must(approve({}));
    expect((await approve({})).data.error.code).toBe('not_ready');
    expect((await reviewer.post(`/api/staff/requests/${id}/move`, { to: 'active' })).data.error.code).toBe('not_paid');
    // Somebody who opened the card page and closed it again hasn't promised to pay.
    await db.prepare(`insert into orders (id, business_id, item, request_id, pence, method, status, ordered_by, created_at) select 'ord_abandoned', business_id, 'review', id, 49900, 'card', 'pending', 'usr_test', created_at from service_requests where id = ?`).bind(id).run();
    const mine = async () => (await must(reviewer.get('/api/staff/requests'))).data.requests.find((r: { id: string }) => r.id === id);
    expect((await reviewer.post(`/api/staff/requests/${id}/move`, { to: 'active' })).data.error.code).toBe('not_paid');
    expect((await mine()).invoiced).toBe(false);
    await db.prepare(`delete from orders where id = 'ord_abandoned'`).run();
    await must(who.browser.post(`${who.at}/requests/${id}/pay`));
    expect((await mine()).invoiced).toBe(true);
    expect((await must(reviewer.get(`/api/staff/requests/${id}`))).data.invoiced).toBe(true);
    expect((await who.browser.post(`${who.at}/requests/${id}/pay`)).data.error.code).toBe('invoice_sent');
    await must(reviewer.post(`/api/staff/requests/${id}/move`, { to: 'active' }));
    const [order] = await rows('select item, pence, method, status from orders where request_id = ?', id);
    expect(order).toEqual({ item: 'review', pence: 49900, method: 'invoice', status: 'pending' });
  });

  it('shows a finding only after a second person has checked the version they read', async () => {
    const { who, reviewer, id } = await activeReview();
    const finding = (await must(reviewer.post(`/api/staff/requests/${id}/findings`, FINDING))).data.id;
    const seen = async () => (await who.workspace()).findings.map((f) => f.id);
    expect(await seen()).toEqual([]);
    const read = async (b: Browser) => (await must(b.get(`/api/staff/requests/${id}`))).data.findings.find((f: { id: string }) => f.id === finding).updatedAt;
    expect((await reviewer.post(`/api/staff/findings/${finding}/publish`, { updatedAt: await read(reviewer) })).data.error.code).toBe('second_person');

    const second = await staffMember('reviewer');
    const first = await read(second);
    await must(reviewer.put(`/api/staff/findings/${finding}`, { ...FINDING, severity: 'high' }));
    expect((await second.post(`/api/staff/findings/${finding}/publish`, { updatedAt: first })).data.error.code).toBe('changed');
    // Editing someone else's finding makes you its author, so you cannot then approve it yourself.
    await must(second.put(`/api/staff/findings/${finding}`, FINDING));
    expect((await second.post(`/api/staff/findings/${finding}/publish`, { updatedAt: await read(second) })).data.error.code).toBe('second_person');
    inbox.length = 0;
    await must(reviewer.post(`/api/staff/findings/${finding}/publish`, { updatedAt: await read(reviewer) }));
    expect(await seen()).toEqual([finding]);
    expect((await reviewer.put(`/api/staff/findings/${finding}`, FINDING)).data.error.code).toBe('published');
    const job = (await must(reviewer.get('/api/staff/requests'))).data.requests.find((r: { id: string }) => r.id === id);
    expect(job).toMatchObject({ toCheck: 0, toMove: 1 });
    // Our drafts are our business: they're in our own record, and the customer's shows only what was published.
    const ours = (await rows<{ action: string }>('select action from audit_log where subject = ? and business_id is null', FINDING.title)).map((r) => r.action);
    expect(ours).toEqual(expect.arrayContaining(['finding.draft', 'finding.edit']));
    const theirs = (await must(who.browser.get(`${who.at}/record`))).data.entries.map((e: { action: string }) => e.action);
    expect(theirs).toContain('finding.publish');
    expect(theirs.filter((a: string) => ['finding.draft', 'finding.edit', 'finding.delete'].includes(a))).toEqual([]);

    await settle();
    const mail = emailsTo(who.browser.email).at(-1)!;
    for (const word of ['booking', 'critical', 'finding', 'weakness', 'customers']) expect(`${mail.subject} ${mail.text}`.toLowerCase()).not.toContain(word);
    expect(JSON.stringify(await who.workspace())).not.toContain('written');
  });

  it('moves a finding from confirmed to verified, with each side doing only its own part', async () => {
    const { who, reviewer, id } = await activeReview();
    const finding = (await must(reviewer.post(`/api/staff/requests/${id}/findings`, FINDING))).data.id;
    const second = await staffMember('admin');
    const updatedAt = (await must(second.get(`/api/staff/requests/${id}`))).data.findings[0].updatedAt;
    await must(second.post(`/api/staff/findings/${finding}/publish`, { updatedAt }));
    const us = (to: string, note = '') => reviewer.post(`/api/staff/findings/${finding}/move`, { to, note });
    const you = (to: string, note = '', b = who.browser) => b.post(`${who.at}/findings/${finding}/move`, { to, note });

    expect((await you('approved')).data.error.code).toBe('wrong_step');
    await must(us('proposed'));
    expect((await us('approved')).data.error.code).toBe('wrong_step');
    const helper = await join(who, 'contributor');
    const helperId = (await must(helper.get('/api/me'))).data.user.id;
    await must(who.browser.post(`${who.at}/findings/${finding}/assign`, { assigneeId: helperId }));
    expect((await you('approved', '', helper)).data.error.code).toBe('not_allowed');
    await must(you('approved'));
    await must(you('testing', 'Deployed to the staging site', helper));
    expect((await you('verified_test')).data.error.code).toBe('wrong_step');
    expect((await us('verified_test')).status).toBe(422);
    await must(us('verified_test', 'Signed in as two test users. Each saw only their own bookings.'));
    await must(you('released'));
    await must(us('verified', 'Repeated the same test on the live site.'));
    const f = (await who.workspace()).findings[0]!;
    expect(f.status).toBe('verified');
    expect(f.verification).toMatch(/Deployed to the staging site[\s\S]*Signed in as two test users[\s\S]*Repeated the same test/);
  });

  it('can be withdrawn without pretending it was fixed', async () => {
    const { who, reviewer, id } = await activeReview();
    const finding = (await must(reviewer.post(`/api/staff/requests/${id}/findings`, FINDING))).data.id;
    const second = await staffMember('reviewer');
    const updatedAt = (await must(second.get(`/api/staff/requests/${id}`))).data.findings[0].updatedAt;
    await must(second.post(`/api/staff/findings/${finding}/publish`, { updatedAt }));
    expect((await who.workspace()).tasks.some((t) => t.ruleKey === `finding:${finding}`)).toBe(true);
    await must(reviewer.post(`/api/staff/findings/${finding}/withdraw`));
    const ws = await who.workspace();
    expect(ws.findings).toEqual([]);
    expect(ws.tasks.filter((t) => t.ruleKey === `finding:${finding}`)).toEqual([]);
    await must(reviewer.del(`/api/staff/findings/${finding}`));
  });

  it('lets the customer accept a risk, but only with a reason', async () => {
    const { who, reviewer, id } = await activeReview();
    const finding = (await must(reviewer.post(`/api/staff/requests/${id}/findings`, FINDING))).data.id;
    const second = await staffMember('reviewer');
    await must(second.post(`/api/staff/findings/${finding}/publish`, { updatedAt: (await must(second.get(`/api/staff/requests/${id}`))).data.findings[0].updatedAt }));
    expect((await who.browser.post(`${who.at}/findings/${finding}/move`, { to: 'accepted' })).status).toBe(422);
    await must(who.browser.post(`${who.at}/findings/${finding}/move`, { to: 'accepted', note: 'We are closing this product next month.' }));
    expect((await who.workspace()).findings[0]!.status).toBe('accepted');
  });
});

describe('incidents and enquiries', () => {
  it('are recorded, and enquiries can be deleted on request', async () => {
    const admin = await staffMember('admin');
    const incident = { title: 'Test exercise', severity: 'low', summary: 'A practice run', discoveredAt: new Date().toISOString(), personalData: true };
    const { data } = await must(admin.post('/api/staff/incidents', incident));
    await must(admin.put(`/api/staff/incidents/${data.id}`, { ...incident, status: 'resolved' }));
    expect((await must(admin.get('/api/staff/incidents'))).data.incidents[0]).toMatchObject({ status: 'resolved', personalData: true });

    const email = unique('enquirer');
    await must(new Browser().post('/api/enquiries', { kind: 'consultation', name: 'Bola', email, message: 'Can we talk?' }));
    const mine = (await must(admin.get('/api/staff/enquiries'))).data.enquiries.find((e: { email: string }) => e.email === email);
    await must(admin.patch(`/api/staff/enquiries/${mine.id}`, { status: 'replied' }));
    await must(admin.del(`/api/staff/enquiries/${mine.id}`));
    expect(await rows('select id from enquiries where email = ?', email)).toEqual([]);
  });
});
