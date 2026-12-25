import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/worker/index.ts';
import { type Browser, CONTEXT, db, type Founder, founder, join, must, rows } from './world.ts';

/**
 * Finds every address under a business by asking the router itself, so a route
 * added later is tested without anyone remembering to add it here.
 */
const ROUTES = [...new Map(app.routes.filter((r) => r.method !== 'ALL' && r.path.startsWith('/api/b/:bid')).map((r) => [`${r.method} ${r.path}`, r])).values()];

type Ids = Record<string, string>;
let victim: Founder;
let outsider: Founder;
let ids: Ids;

/** A valid body for each route, pointing at the victim's records wherever a record can be named. */
const bodies = (i: Ids): Record<string, unknown> => ({
  'PATCH /': { name: 'Taken over', context: CONTEXT },
  'DELETE /': { name: 'Victim Ltd' },
  'PUT /facts/:question': { answer: 'yes' },
  'POST /facts/import': { answers: { backups: 'yes' } },
  'PATCH /preferences': { emailReminders: false },
  'PATCH /assistant-settings': { services: true },
  'POST /support-access': { days: 7 },
  'POST /projects': { name: 'X', kind: 'saas' },
  'PUT /projects/:id': { name: 'X', kind: 'saas' },
  'POST /people': { name: 'X', kind: 'developer' },
  'PUT /people/:id': { name: 'X', kind: 'developer' },
  'POST /assets': { name: 'X', category: 'hosting', projectId: i.projects, ownerPersonId: i.people },
  'POST /assets/bulk': { items: [{ name: 'X', category: 'hosting', projectId: i.projects }] },
  'PUT /assets/:id': { name: 'X', category: 'hosting' },
  'POST /access': { personId: i.people, assetId: i.assets, level: 'admin' },
  'PATCH /access/:id': { level: 'owner', endsOn: null },
  'POST /credentials': { label: 'X', kind: 'api_key', action: 'replace', assetId: i.assets },
  'PUT /credentials/:id': { label: 'X', kind: 'api_key', action: 'replace' },
  'POST /credentials/:id/stage': { stage: 'stored', done: true },
  'POST /evidence': { assetId: i.assets, note: 'mine now' },
  'POST /backups': { what: 'X', assetId: i.assets },
  'PUT /backups/:id': { what: 'X' },
  'POST /contacts': { name: 'X', purpose: 'X', reach: 'X' },
  'PUT /contacts/:id': { name: 'X', purpose: 'X', reach: 'X' },
  'POST /tasks': { title: 'X', area: 'ownership' },
  'PUT /tasks/:id': { title: 'X', area: 'ownership' },
  'POST /tasks/:id/dismiss': { note: 'not needed' },
  'POST /tasks/:id/assign': { assigneeId: null },
  'POST /assets/:id/ask': { assigneeId: i.user },
  'POST /people/:id/review': { decisions: [{ accessId: i.asset_access, decision: 'remove' }] },
  'POST /people/:id/offboarding': { endsOn: '2027-01-31' },
  'PATCH /offboardings/:id/steps/:step': { status: 'confirmed' },
  'POST /invites': { email: 'outsider@example.test', role: 'viewer', personId: i.people },
  'PATCH /members/:user': { role: 'viewer' },
  'POST /requests': { kind: 'review', scopes: ['signin'], details: 'X', projectId: i.projects },
  'POST /requests/:id/messages': { body: 'hello' },
  'POST /requests/:id/authorise': { scopeText: '', quotePence: 0, permission: true },
  'POST /approvals': { kind: 'domain', details: 'Move it to our account', assetId: i.assets, approverId: i.user },
  'POST /approvals/:id/answer': { answer: 'approved' },
  'POST /findings/:id/move': { to: 'accepted', note: 'I accept this on their behalf' },
  'POST /findings/:id/assign': { assigneeId: null },
  'POST /orders': { item: 'essentials' },
  'POST /websites': { address: 'example.com' },
  'POST /websites/:id/proof': {},
  'POST /websites/:id/check': { step: 'records' },
  'PATCH /websites/:id': { watch: false },
  'POST /problems/:id/leave': { note: 'We know about this', place: '' },
  'POST /problems/:id/reopen': {},
  'POST /assistant': { messages: [{ role: 'user', text: 'What do they have?' }] },
});

const TABLE_FOR: Record<string, string> = { websites: 'websites', problems: 'site_problems', projects: 'projects', people: 'people', assets: 'assets', access: 'asset_access', credentials: 'credentials', evidence: 'evidence', backups: 'backups', contacts: 'emergency_contacts', tasks: 'tasks', offboardings: 'offboardings', invites: 'invites', requests: 'service_requests', findings: 'findings', orders: 'orders', approvals: 'approvals', members: 'user' };
function address(path: string, bid: string, i: Ids) {
  const local = path.replace('/api/b/:bid', '') || '/';
  const group = local.split('/')[1]!;
  const filled = local.replace(':step', i.offboarding_steps!).replace(':question', 'backups').replace(':user', i.user!).replace(':id', i[TABLE_FOR[group] ?? ''] ?? 'none');
  return { local, url: `/api/b/${bid}${filled === '/' ? '' : filled}` };
}

const TABLES = ['websites', 'site_problems', 'businesses', 'memberships', 'invites', 'projects', 'people', 'assets', 'asset_access', 'access_decisions', 'evidence', 'credentials', 'facts', 'backups', 'emergency_contacts', 'tasks', 'offboardings', 'offboarding_steps', 'service_requests', 'request_messages', 'findings', 'orders', 'approvals', 'notifications', 'audit_log', 'support_grants', 'assistant_usage'];
const snapshot = async (bid: string) => Object.fromEntries(await Promise.all(TABLES.map(async (table) => [table, await rows(`select * from ${table} where ${table === 'businesses' ? 'id' : 'business_id'} = ? order by rowid`, bid)])));

/** A business with at least one of everything. */
async function full(name: string, email?: string): Promise<{ who: Founder; ids: Ids }> {
  const who = await founder({ name, plan: 'secure', email });
  const { browser: b, at, bid } = who;
  const id = async (path: string, body: unknown) => (await must(b.post(`${at}${path}`, body))).data.id as string;
  await id('/projects', { name: 'Booking app', kind: 'saas' });
  const people = await id('/people', { name: 'Sam', kind: 'developer', email: 'sam@example.test' });
  const assets = await id('/assets', { name: 'Hosting', category: 'hosting', owner: 'other', ownerPersonId: people, twoStep: 'off' });
  await id('/access', { personId: people, assetId: assets, level: 'admin' });
  await id('/credentials', { label: 'Mail key', kind: 'api_key', action: 'replace', assetId: assets });
  await id('/evidence', { assetId: assets, note: 'Screenshot kept in our folder' });
  await id('/backups', { what: 'Database', assetId: assets });
  await id('/contacts', { name: 'Host support', purpose: 'Site down', reach: '020 7946 0000' });
  await id(`/people/${people}/offboarding`, { endsOn: '2027-01-31' });
  await id('/invites', { email: `helper-${bid}@example.test`, role: 'viewer' });
  const requests = await id('/requests', { kind: 'review', scopes: ['signin'], details: 'Please look' });
  await must(b.post(`${at}/requests/${requests}/messages`, { body: 'Hello' }));
  await must(b.post(`${at}/orders`, { item: 'secure' }).then(async (r) => (r.status === 409 ? (await db.prepare(`insert into orders (id, business_id, item, pence, method, ordered_by) values (?, ?, 'secure', 24900, 'invoice', 'usr')`).bind(`ord_${bid.slice(4)}`, bid).run(), { ...r, status: 200 }) : r)));
  await db.prepare(`insert into findings (id, business_id, request_id, title, description, service, evidence, impact, recommendation, effort, severity, limitations, written_by, published_at) values (?, ?, ?, 'T', 'D', 'S', 'E', 'I', 'R', 'E', 'high', 'L', 'someone', '2026-12-01T00:00:00.000Z')`).bind(`fnd_${bid.slice(4)}`, bid, requests).run();
  await db.prepare(`insert into approvals (id, business_id, kind, details, asked_by_id, asked_by, approver_id, approver) select ?, business_id, 'domain', 'Move the domain', 'usr_gone', 'Somebody', user_id, 'Ngozi' from memberships where business_id = ?`).bind(`apr_${bid.slice(4)}`, bid).run();
  await db.prepare(`insert into websites (id, business_id, host, domain, code, proof, due_at) values (?, ?, 'shop.example.net', 'example.net', 'fs-0123', 'dns', '2027-01-01')`).bind(`web_${bid.slice(4)}`, bid).run();
  await db.prepare(`insert into site_problems (id, business_id, website_id, rule, severity, first_seen_at, last_seen_at) values (?, ?, ?, 'no-dmarc', 'medium', '2026-12-01', '2026-12-01')`).bind(`prb_${bid.slice(4)}`, bid, `web_${bid.slice(4)}`).run();
  await must(b.post(`${at}/support-access`, { days: 1 }));
  const found: Ids = {};
  for (const table of TABLES.filter((t) => !['businesses', 'memberships', 'facts', 'assistant_usage'].includes(t))) found[table] = String((await rows<{ id: string }>(`select id from ${table} where business_id = ? limit 1`, bid))[0]?.id ?? '');
  found.user = (await rows<{ user_id: string }>('select user_id from memberships where business_id = ?', bid))[0]!.user_id;
  return { who, ids: found };
}

const call = (b: Browser, method: string, url: string, body: unknown) => b.send(method, url, method === 'GET' ? undefined : (body ?? {}));

beforeAll(async () => {
  const v = await full('Victim Ltd');
  victim = v.who;
  ids = v.ids;
  outsider = (await full('Outsider Ltd')).who;
}, 30_000);

describe('one customer can never reach another', () => {
  it('knows about every route', () => {
    expect(ROUTES.length).toBeGreaterThan(62);
    const known = bodies(ids);
    const missing = ROUTES.filter((r) => r.method !== 'GET' && r.method !== 'DELETE').map((r) => `${r.method} ${r.path.replace('/api/b/:bid', '') || '/'}`)
      .filter((k) => !(k in known) && !/\/(done|reopen|reviewed|removed|complete|withdraw|pay|cancel|read)$/.test(k));
    expect(missing, 'give each new route a realistic body above').toEqual([]);
  });

  it('answers "not found" to someone from another business, on every route, and changes nothing', async () => {
    const before = await snapshot(victim.bid);
    for (const route of ROUTES) {
      const { local, url } = address(route.path, victim.bid, ids);
      const res = await call(outsider.browser, route.method, url, bodies(ids)[`${route.method} ${local}`]);
      expect(res.status, `${route.method} ${url}`).toBe(404);
      expect(res.data.error.message).toBe('That business could not be found. It may have been removed.');
    }
    expect(await snapshot(victim.bid)).toEqual(before);
  });

  it('asks a visitor who is not signed in to sign in, on every route', async () => {
    const { Browser } = await import('./world.ts');
    const visitor = new Browser();
    for (const route of ROUTES) {
      const { local, url } = address(route.path, victim.bid, ids);
      expect((await call(visitor, route.method, url, bodies(ids)[`${route.method} ${local}`])).status, `${route.method} ${url}`).toBe(401);
    }
  });

  it('refuses another customer’s record ids inside your own business', async () => {
    const before = await snapshot(victim.bid);
    const secrets = ['Victim', 'shop.example.net', 'Booking app', 'Sam', 'Mail key', 'Host support', '020 7946', 'Screenshot kept', victim.browser.email];
    for (const route of ROUTES) {
      const { local, url } = address(route.path, outsider.bid, ids);
      const namesARecord = local.includes(':') || JSON.stringify(bodies(ids)[`${route.method} ${local}`] ?? {}).includes('_');
      if (!namesARecord || local === '/facts/:question' || local === '/') continue;
      const res = await call(outsider.browser, route.method, url, bodies(ids)[`${route.method} ${local}`]);
      expect([404, 422], `${route.method} ${url} gave ${res.status} ${JSON.stringify(res.data).slice(0, 200)}`).toContain(res.status);
      expect(['not_found', 'unknown_reference'], `${route.method} ${url}`).toContain(res.data.error.code);
    }
    const mine = JSON.stringify(await snapshot(outsider.bid));
    for (const id of Object.values(ids).filter(Boolean)) expect(mine).not.toContain(id);
    expect(await snapshot(victim.bid)).toEqual(before);
    const seen = JSON.stringify(await outsider.workspace());
    expect(seen).not.toContain(victim.bid);
    expect(seen).not.toContain(secrets.at(-1));
  });

  it('never lists a business you do not belong to', async () => {
    const { data } = await must(outsider.browser.get('/api/me'));
    expect(data.businesses.map((b: { id: string }) => b.id)).toEqual([outsider.bid]);
  });
});

describe('roles', () => {
  /** What someone who is not a manager may still call. Everything else has to be refused. */
  const VIEWER_MAY = ['GET /workspace', 'GET /notifications', 'POST /notifications/read', 'PATCH /preferences', 'DELETE /members/:user', 'POST /assistant'];
  const CONTRIBUTOR_MAY = ['GET /workspace', 'GET /notifications', 'POST /notifications/read', 'PATCH /preferences', 'DELETE /members/:user', 'POST /tasks/:id/done', 'POST /findings/:id/move'];
  const OWNER_ONLY = ['DELETE /', 'POST /support-access', 'PATCH /members/:user', 'POST /requests/:id/authorise', 'POST /requests/:id/pay', 'POST /orders', 'POST /orders/:id/cancel'];

  it('a viewer can look but not change', async () => {
    const viewer = await join(victim, 'viewer');
    const before = await snapshot(victim.bid);
    for (const route of ROUTES) {
      const { local, url } = address(route.path, victim.bid, ids);
      if (VIEWER_MAY.includes(`${route.method} ${local}`)) continue;
      const res = await call(viewer, route.method, url, bodies(ids)[`${route.method} ${local}`]);
      expect(res.status, `${route.method} ${url}`).toBe(403);
      expect(res.data.error.code).toBe('not_allowed');
    }
    expect((await viewer.del(`${victim.at}/members/${ids.user}`)).data.error.code).toBe('not_allowed');
    expect(await snapshot(victim.bid)).toEqual(before);
    expect(JSON.stringify((await viewer.get(`${victim.at}/workspace`)).data)).toContain('Mail key');
  });

  it('a contributor sees only what they were given', async () => {
    const helper = await join(victim, 'contributor');
    const before = await snapshot(victim.bid);
    for (const route of ROUTES) {
      const { local, url } = address(route.path, victim.bid, ids);
      if (CONTRIBUTOR_MAY.includes(`${route.method} ${local}`)) continue;
      const res = await call(helper, route.method, url, bodies(ids)[`${route.method} ${local}`]);
      expect(res.status, `${route.method} ${url}`).toBe(403);
    }
    expect((await helper.post(`${victim.at}/tasks/${ids.tasks}/done`, {})).status).toBe(404);
    expect((await helper.post(`${victim.at}/findings/${ids.findings}/move`, { to: 'accepted', note: 'A long enough note' })).status).toBe(404);
    expect((await helper.del(`${victim.at}/members/${ids.user}`)).status).toBe(403);
    expect(await snapshot(victim.bid)).toEqual(before);

    const empty = (await must(helper.get(`${victim.at}/workspace`))).data;
    for (const list of ['people', 'assets', 'access', 'credentials', 'backups', 'contacts', 'tasks', 'findings', 'requests', 'invites', 'decisions', 'approvals', 'evidence', 'projects', 'offboardings', 'websites', 'problems']) expect(empty[list], list).toEqual([]);

    // Now give them one task about one account.
    const me = empty.me.userId;
    const task = (await victim.workspace()).tasks.find((t) => t.ruleKey === `asset:${ids.assets}:two-step`)!;
    await must(victim.browser.post(`${victim.at}/tasks/${task.id}/assign`, { assigneeId: me }));
    const ws = (await must(helper.get(`${victim.at}/workspace`))).data;
    expect(ws.tasks.map((t: { id: string }) => t.id)).toEqual([task.id]);
    expect(ws.assets).toHaveLength(1);
    expect(ws.assets[0]).toMatchObject({ name: 'Hosting', owner: 'unknown', ownerPersonId: null, twoStep: 'unknown', notes: '' });
    const text = JSON.stringify(ws);
    for (const hidden of ['Sam', 'Mail key', 'Host support', victim.browser.email]) expect(text, hidden).not.toContain(hidden);
  });

  it('an administrator can do everything except what belongs to an owner', async () => {
    const admin = await join(victim, 'admin');
    for (const route of ROUTES) {
      const { local, url } = address(route.path, victim.bid, ids);
      if (!OWNER_ONLY.includes(`${route.method} ${local}`)) continue;
      expect((await call(admin, route.method, url, bodies(ids)[`${route.method} ${local}`])).data.error?.code, `${route.method} ${url}`).toBe('not_allowed');
    }
    expect((await admin.del(`${victim.at}/members/${ids.user}`)).data.error.code).toBe('not_allowed');
    expect((await admin.post(`${victim.at}/invites`, { email: 'another-admin@example.test', role: 'admin' })).data.error.code).toBe('not_allowed');
    expect((await admin.post(`${victim.at}/people`, { name: 'Added by admin', kind: 'employee' })).status).toBe(200);
  });
});
