import { describe, expect, it } from 'vitest';
import { db, founder, join, must, rows } from './world.ts';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe('the register and the action plan', () => {
  it('turns facts into tasks, and finished facts into finished tasks', async () => {
    const { browser: b, at, workspace } = await founder();
    const { data } = await must(b.post(`${at}/assets`, { name: 'Main email', category: 'email', serviceId: 'google-workspace', owner: 'business', twoStep: 'off', recovery: 'ready', storage: 'vault' }));
    const task = data.workspace.tasks.find((t: { ruleKey: string }) => t.ruleKey === `asset:${data.id}:two-step`);
    expect(task).toMatchObject({ status: 'open', title: 'Turn on two-step sign-in for Main email', assetId: data.id });
    expect(task.priority).toBeGreaterThan(80);

    const done = await must(b.post(`${at}/tasks/${task.id}/done`, { note: 'Passkey added on both laptops' }));
    const ws = done.data.workspace;
    expect(ws.assets[0]).toMatchObject({ twoStep: 'on', verification: 'evidenced' });
    expect(ws.tasks.find((t: { id: string }) => t.id === task.id)).toMatchObject({ status: 'done', closedBy: 'Ngozi', closedNote: 'Passkey added on both laptops' });
    expect(ws.evidence[0]).toMatchObject({ note: 'Passkey added on both laptops', assetId: data.id });

    // Turning it off again brings the problem back as a new task and withdraws the evidence.
    await must(b.put(`${at}/assets/${data.id}`, { name: 'Main email', category: 'email', owner: 'business', twoStep: 'off', recovery: 'ready', storage: 'vault' }));
    const after = await workspace();
    expect(after.assets[0]!.verification).toBe('stated');
    expect(after.tasks.filter((t) => t.ruleKey === task.ruleKey).map((t) => t.status).toSorted()).toEqual(['done', 'open']);
  });

  it('does not call a deleted problem a solved one', async () => {
    const { browser: b, at, workspace } = await founder();
    const asset = (await must(b.post(`${at}/assets`, { name: 'Old host', category: 'hosting', twoStep: 'off', owner: 'other' }))).data.id;
    const person = (await must(b.post(`${at}/people`, { name: 'Sam', kind: 'developer' }))).data.id;
    await must(b.post(`${at}/access`, { personId: person, assetId: asset, level: 'admin', endsOn: day(-3) }));
    expect((await workspace()).tasks.filter((t) => t.status === 'open').length).toBeGreaterThan(2);
    await must(b.del(`${at}/assets/${asset}`));
    const ws = await workspace();
    expect(ws.assets).toEqual([]);
    expect(ws.access).toEqual([]);
    expect(ws.tasks.filter((t) => t.status === 'done')).toEqual([]);
    expect(ws.tasks.filter((t) => t.ruleKey?.includes(asset))).toEqual([]);
  });

  it('keeps a task set aside with a reason, and brings it back if the problem returns later', async () => {
    const { browser: b, at, workspace } = await founder();
    const id = (await must(b.post(`${at}/assets`, { name: 'Blog', category: 'hosting', owner: 'business', twoStep: 'off', recovery: 'ready', storage: 'vault', criticality: 'useful' }))).data.id;
    const key = `asset:${id}:two-step`;
    const task = (await workspace()).tasks.find((t) => t.ruleKey === key)!;
    expect((await b.post(`${at}/tasks/${task.id}/dismiss`, { note: '' })).status).toBe(422);
    await must(b.post(`${at}/tasks/${task.id}/dismiss`, { note: 'Closing this account next week' }));
    await must(b.post(`${at}/people`, { name: 'Someone', kind: 'employee' }));
    expect((await workspace()).tasks.filter((t) => t.ruleKey === key).map((t) => t.status)).toEqual(['dismissed']);
    const save = (twoStep: string) => must(b.put(`${at}/assets/${id}`, { name: 'Blog', category: 'hosting', owner: 'business', twoStep, recovery: 'ready', storage: 'vault', criticality: 'useful' }));
    await save('on');
    await save('off');
    expect((await workspace()).tasks.filter((t) => t.ruleKey === key && t.status === 'open')).toHaveLength(1);
  });

  it('adds several services at once, fills in what it knows and skips what is already there', async () => {
    const { browser: b, at } = await founder();
    await must(b.post(`${at}/assets`, { name: 'GitHub', category: 'code', serviceId: 'github' }));
    const { data } = await must(b.post(`${at}/assets/bulk`, { items: [{ serviceId: 'github' }, { serviceId: 'stripe' }, { name: 'Our old server', category: 'hosting' }, { serviceId: 'stripe' }] }));
    expect(data.workspace.assets.map((a: { name: string; category: string }) => `${a.name}/${a.category}`).toSorted()).toEqual(['GitHub/code', 'Our old server/hosting', 'Stripe/payments']);
    expect((await b.post(`${at}/assets/bulk`, { items: [{ serviceId: 'stripe' }] })).data.error.code).toBe('already_there');
  });

  it('holds the free plan to its limits', async () => {
    const { browser: b, at } = await founder({ plan: 'free' });
    const items = Array.from({ length: 9 }, (_, i) => ({ name: `Account ${i}`, category: 'external' }));
    expect((await b.post(`${at}/assets/bulk`, { items })).data.error.code).toBe('plan_limit');
    await must(b.post(`${at}/assets/bulk`, { items: items.slice(0, 8) }));
    expect((await b.post(`${at}/assets`, { name: 'One more', category: 'external' })).data.error.code).toBe('plan_limit');
    const person = (await must(b.post(`${at}/people`, { name: 'Second', kind: 'developer' }))).data.id;
    expect((await b.post(`${at}/people`, { name: 'Third', kind: 'developer' })).data.error.code).toBe('plan_limit');
    expect((await b.post(`${at}/people/${person}/offboarding`, { endsOn: day(3) })).data.error.code).toBe('plan_limit');
  });

  it('follows a credential from exposed to replaced', async () => {
    const { browser: b, at, workspace } = await founder();
    const id = (await must(b.post(`${at}/credentials`, { label: 'Mail service key', kind: 'api_key', action: 'replace', seenIn: ['chat'] }))).data.id;
    const live = async () => (await workspace()).tasks.find((t) => t.ruleKey === `credential:${id}`)!;
    expect(await live()).toMatchObject({ status: 'open', title: 'Replace Mail service key' });
    expect((await b.post(`${at}/tasks/${(await live()).id}/done`, {})).data.error).toMatchObject({ code: 'finish_elsewhere', link: `/app/credentials/${id}` });
    for (const stage of ['replaced', 'stored', 'verified', 'revoked']) await must(b.post(`${at}/credentials/${id}/stage`, { stage, done: true }));
    expect((await live()).status).toBe('open');
    // Something broke after all: the step can be taken back, and it's on the plan again.
    await must(b.post(`${at}/credentials/${id}/stage`, { stage: 'verified', done: false }));
    expect((await live()).steps).toContain('Checked that everything still works.');
    await must(b.post(`${at}/credentials/${id}/stage`, { stage: 'verified', done: true }));
    await must(b.post(`${at}/credentials/${id}/stage`, { stage: 'cleaned', done: true }));
    expect((await live()).status).toBe('done');
  });

  it('lists the same person once per account', async () => {
    const { browser: b, at } = await founder();
    const assetId = (await must(b.post(`${at}/assets`, { name: 'Host', category: 'hosting' }))).data.id;
    const personId = (await must(b.post(`${at}/people`, { name: 'Sam', kind: 'developer' }))).data.id;
    await must(b.post(`${at}/access`, { personId, assetId, level: 'admin' }));
    expect((await b.post(`${at}/access`, { personId, assetId, level: 'member' })).data.error.code).toBe('already_there');
  });

  it('records evidence and stops trusting it when it goes', async () => {
    const { browser: b, at, workspace } = await founder();
    const assetId = (await must(b.post(`${at}/assets`, { name: 'Host', category: 'hosting' }))).data.id;
    expect((await b.post(`${at}/evidence`, { assetId })).status).toBe(422);
    expect((await b.post(`${at}/evidence`, { assetId, url: 'javascript:alert(1)' })).status).toBe(422);
    expect((await b.post(`${at}/evidence`, { assetId, url: 'http://example.test/a' })).status).toBe(422);
    await must(b.post(`${at}/evidence`, { assetId, note: 'Seen in settings', url: 'https://example.test/a' }));
    const ws = await workspace();
    expect(ws.assets[0]!.verification).toBe('evidenced');
    await must(b.del(`${at}/evidence/${ws.evidence[0]!.id}`));
    expect((await workspace()).assets[0]!.verification).toBe('stated');
  });

  it('keeps backup dates honest', async () => {
    const { browser: b, at, workspace } = await founder();
    expect((await b.post(`${at}/backups`, { what: 'Database', lastBackupOn: day(5) })).status).toBe(422);
    const id = (await must(b.post(`${at}/backups`, { what: 'Database', where: 'A second account' }))).data.id;
    const restore = (await workspace()).tasks.find((t) => t.ruleKey === `backup:${id}:restore`)!;
    await must(b.post(`${at}/tasks/${restore.id}/done`, {}));
    expect((await workspace()).backups[0]!.lastRestoreOn).toBe(day(0));
  });

  it('takes answers from a free check and ignores anything else sent with them', async () => {
    const { browser: b, at, workspace } = await founder();
    await must(b.post(`${at}/facts/import`, { answers: { backups: 'no', 'made-up': 'yes', 'mfa-email': 'perhaps', 'password-manager': 'yes' } }));
    const ws = await workspace();
    expect(Object.keys(ws.facts).toSorted()).toEqual(['backups', 'password-manager']);
    expect(ws.tasks.some((t) => t.ruleKey === 'fact:backups')).toBe(true);
    expect((await b.put(`${at}/facts/made-up`, { answer: 'yes' })).status).toBe(404);
  });
});

describe('passwords and keys are refused wherever someone might type them', () => {
  // Put together from pieces so that nothing in this file looks like a real key to a scanner.
  const stripeKey = ['sk', 'live', '51HxYzAbCdEfGhIjKlMnOpQrStUvWx'].join('_');
  it('on the server too, not only in the browser', async () => {
    const { browser: b, at, bid } = await founder();
    const assetId = (await must(b.post(`${at}/assets`, { name: 'Host', category: 'hosting' }))).data.id;
    const attempts: [string, unknown][] = [
      ['/assets', { name: 'Stripe', category: 'payments', notes: `the key is ${stripeKey}` }],
      ['/credentials', { label: stripeKey, kind: 'api_key', action: 'replace' }],
      ['/credentials', { label: 'Mail', kind: 'password', action: 'replace', notes: 'password: Hunter2!Horse' }],
      ['/evidence', { assetId, note: `postgres://admin:s3cretpass@db.example.test:5432/app` }],
      ['/tasks', { title: 'Rotate', detail: `-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBg`, area: 'credentials' }],
      ['/requests', { kind: 'other', details: `Here is my key ${stripeKey}` }],
      ['/people', { name: 'Sam', kind: 'developer', notes: `token ${['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_')}` }],
    ];
    for (const [path, body] of attempts) {
      const res = await b.post(`${at}${path}`, body);
      expect(res.status, path).toBe(422);
      expect(res.data.error.code, `${path} ${JSON.stringify(res.data)}`).toBe('secret');
      expect(JSON.stringify(res.data)).not.toContain(stripeKey);
    }
    for (const table of ['assets', 'credentials', 'evidence', 'tasks', 'service_requests', 'people', 'audit_log']) expect(JSON.stringify(await rows(`select * from ${table} where business_id = ?`, bid))).not.toMatch(/sk_live|Hunter2|s3cretpass|BEGIN PRIVATE|ghp_/);
  });
});

describe('working with others', () => {
  it('lets a contributor say something is done, and a manager confirm it', async () => {
    const owner = await founder();
    const { browser: b, at, workspace } = owner;
    const asset = (await must(b.post(`${at}/assets`, { name: 'Host', category: 'hosting', owner: 'business', twoStep: 'off', recovery: 'ready', storage: 'vault' }))).data.id;
    const helper = await join(owner, 'contributor');
    const helperId = (await must(helper.get('/api/me'))).data.user.id;
    const task = (await workspace()).tasks.find((t) => t.ruleKey === `asset:${asset}:two-step`)!;
    await must(b.post(`${at}/tasks/${task.id}/assign`, { assigneeId: helperId }));
    await must(helper.post(`${at}/tasks/${task.id}/done`, { note: 'Turned on for the team' }));

    let ws = await workspace();
    expect(ws.tasks.find((t) => t.id === task.id)!.status).toBe('waiting');
    expect(ws.assets[0]!.twoStep).toBe('off');
    const { data } = await must(b.get(`${at}/notifications`));
    expect(data.notifications[0]).toMatchObject({ title: 'The contributor says a task is done' });

    await must(b.post(`${at}/tasks/${task.id}/reopen`));
    expect((await workspace()).tasks.find((t) => t.id === task.id)!.status).toBe('open');
    await must(helper.post(`${at}/tasks/${task.id}/done`, { note: 'Really done now' }));
    await must(b.post(`${at}/tasks/${task.id}/done`));
    ws = await workspace();
    expect(ws.tasks.find((t) => t.id === task.id)!.status).toBe('done');
    expect(ws.assets[0]!.twoStep).toBe('on');
  });

  it('asks a named person to confirm who controls an account', async () => {
    const owner = await founder();
    const { browser: b, at, workspace } = owner;
    const asset = (await must(b.post(`${at}/assets`, { name: 'Domain', category: 'domain', owner: 'business' }))).data.id;
    const helper = await join(owner, 'contributor');
    const helperId = (await must(helper.get('/api/me'))).data.user.id;
    await must(b.post(`${at}/assets/${asset}/ask`, { assigneeId: helperId }));
    expect((await b.post(`${at}/assets/${asset}/ask`, { assigneeId: helperId })).data.error.code).toBe('already_asked');
    const task = (await workspace()).tasks.find((t) => t.kind === 'confirm_owner')!;
    expect((await b.post(`${at}/tasks/${task.id}/done`)).data.error.code).toBe('not_allowed');
    await must(helper.post(`${at}/tasks/${task.id}/done`, { note: 'Registered to the company address' }));
    expect((await workspace()).assets[0]!.verification).toBe('confirmed');
  });

  it('gives work to someone who was only just invited', async () => {
    const owner = await founder();
    const { browser: b, at, workspace } = owner;
    const invited = `later-${Date.now()}@example.test`;
    const inviteId = (await must(b.post(`${at}/invites`, { email: invited, role: 'contributor' }))).data.id;
    const taskId = (await must(b.post(`${at}/tasks`, { title: 'Write the handover notes', area: 'continuity', assigneeId: inviteId }))).data.id;
    expect((await workspace()).tasks.find((t) => t.id === taskId)!.assigneeId).toBe(inviteId);
    const helper = await join(owner, 'contributor', invited);
    const helperId = (await must(helper.get('/api/me'))).data.user.id;
    expect((await workspace()).tasks.find((t) => t.id === taskId)!.assigneeId).toBe(helperId);
  });

  it('always leaves a business with an owner', async () => {
    const owner = await founder();
    const { browser: b, at } = owner;
    const me = (await must(b.get('/api/me'))).data.user.id;
    expect((await b.patch(`${at}/members/${me}`, { role: 'viewer' })).data.error.code).toBe('only_owner');
    expect((await b.del(`${at}/members/${me}`)).data.error.code).toBe('only_owner');
    const admin = await join(owner, 'admin');
    const adminId = (await must(admin.get('/api/me'))).data.user.id;
    await must(b.patch(`${at}/members/${adminId}`, { role: 'owner' }));
    await must(b.del(`${at}/members/${me}`));
    expect((await b.get(`${at}/workspace`)).status).toBe(404);
  });

  it('only lets the invited address accept, once', async () => {
    const owner = await founder();
    const { emailsTo, Browser, unique } = await import('./world.ts');
    const email = unique('invited');
    await must(owner.browser.post(`${owner.at}/invites`, { email, role: 'viewer' }));
    const token = /\/app\/invite#(\S+)/.exec(emailsTo(email).at(-1)!.text)![1]!;
    expect(JSON.stringify(await rows('select * from invites'))).not.toContain(token);
    const look = await must(new Browser().post('/api/invitations/look', { token }));
    expect(look.data).toMatchObject({ business: 'Larkrise', role: 'viewer' });
    expect(look.data.sentTo).not.toBe(email);
    const stranger = await new Browser().signIn();
    expect((await stranger.post('/api/invitations/accept', { token })).data.error.code).toBe('other_email');
    const guest = await new Browser().signIn(email);
    await must(guest.post('/api/invitations/accept', { token }));
    expect((await guest.post('/api/invitations/accept', { token })).status).toBe(404);
  });
});

describe('the record of changes', () => {
  it('names who did what, and cannot be edited or removed', async () => {
    const { browser: b, at, bid } = await founder();
    await must(b.post(`${at}/people`, { name: 'Sam', kind: 'developer' }));
    const { data } = await must(b.get(`${at}/record`));
    expect(data.entries[0]).toMatchObject({ actor: 'Ngozi', action: 'person.create', subject: 'Sam', staff: false });
    await expect(db.prepare(`update audit_log set actor = 'Nobody' where business_id = ?`).bind(bid).run()).rejects.toThrow();
    await expect(db.prepare('delete from audit_log where business_id = ?').bind(bid).run()).rejects.toThrow();
    expect(await rows('select id from audit_log where business_id = ?', bid)).toHaveLength(data.entries.length);
    // Deleting the business takes its record with it, because it is the customer's data.
    await must(b.del(at, { name: 'Larkrise' }));
    expect(await rows('select id from audit_log where business_id = ?', bid)).toHaveLength(0);
  });

  it('comes in pages without missing anything that happened in the same instant', async () => {
    const { browser: b, at, bid } = await founder();
    const same = Array.from({ length: 130 }, (_, i) => db.prepare(`insert into audit_log (id, business_id, actor, action, subject, at) values (?, ?, 'Ngozi', 'asset.create', ?, '2026-01-05T09:00:00.000Z')`).bind(`log_${String(i).padStart(20, '0')}`, bid, `Account ${i}`));
    await db.batch(same);
    const first = (await must(b.get(`${at}/record`))).data;
    expect(first.entries).toHaveLength(100);
    const second = (await must(b.get(`${at}/record?before=${encodeURIComponent(first.next)}`))).data;
    expect(second.next).toBeNull();
    const all = [...first.entries, ...second.entries].map((e: { id: string }) => e.id);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength((await rows('select id from audit_log where business_id = ?', bid)).length);
  });

  it('gives you a copy of everything', async () => {
    const { browser: b, at } = await founder();
    await must(b.post(`${at}/people`, { name: 'Sam', kind: 'developer' }));
    const { data } = await must(b.get(`${at}/export`));
    expect(data.workspace.people.map((p: { name: string }) => p.name)).toContain('Sam');
    expect(data.record.length).toBeGreaterThan(1);
  });
});
