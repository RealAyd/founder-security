import { describe, expect, it } from 'vitest';
import { addDays } from '../../src/shared/dates.ts';
import type { Asset } from '../../src/shared/model.ts';
import { approversFor, comingUp, rackKeys, rackSummary, waitingForYou } from '../../src/shared/overview.ts';
import { byImportance, protectionAdvice } from '../../src/shared/protection.ts';
import { SAMPLE_DAY, sampleWorkspace } from '../../src/shared/sample.ts';

const ws = sampleWorkspace();
const asset = (patch: Partial<Asset>): Asset => ({ ...ws.assets[0]!, serviceId: null, owner: 'business', ownerPersonId: null, twoStep: 'on', recovery: 'ready', criticality: 'important', ...patch });

describe('the key rack', () => {
  it('shows a missing key when any account of that kind is held by someone else', () => {
    const keys = rackKeys({ people: ws.people, assets: [asset({ id: 'a', category: 'domain' }), asset({ id: 'b', category: 'domain', name: 'Second domain', owner: 'other', ownerPersonId: ws.people[1]!.id })] });
    expect(keys[0]).toMatchObject({ id: 'domain', state: 'away', holder: ws.people[1]!.name, more: 1 });
    expect(keys.slice(1).every((k) => k.state === 'empty')).toBe(true);
  });
  it('counts an app builder as both the code and the hosting', () => {
    const keys = rackKeys({ people: [], assets: [asset({ category: 'builder' })] });
    expect(keys.filter((k) => k.state === 'held').map((k) => k.id)).toEqual(['hosting', 'code']);
  });
  it('looks at the mailbox before the service that sends newsletters', () => {
    const keys = rackKeys({ people: [], assets: [asset({ category: 'email', serviceId: 'slack', owner: 'other' }), asset({ category: 'email', serviceId: 'gmail', name: 'Gmail', owner: 'founder' })] });
    expect(keys.at(-1)).toMatchObject({ state: 'held', holder: 'A founder' });
  });
  it('says it in words too', () => {
    expect(rackSummary(rackKeys({ people: [], assets: [] }))).toContain('Hang up your keys');
    expect(rackSummary(rackKeys({ people: [], assets: [asset({ category: 'domain', owner: 'other' }), asset({ category: 'code', owner: 'unknown' }), asset({ category: 'payments' })] })))
      .toBe('You hold 1 of the six. Someone else has your domain name. Nobody has said who holds your source code. You haven’t added your hosting, database and email yet.');
  });
});

describe('what waits for a yes', () => {
  const approval = (patch: object) => ({ id: 'a', kind: 'domain' as const, assetId: null, assetName: '', details: 'Move it', status: 'waiting' as const, askedById: 'tunde', askedBy: 'Tunde', approverId: 'ngozi', approver: 'Ngozi', note: '', createdAt: '', closedAt: null, ...patch });
  const waiting = (role: 'owner' | 'admin' | 'viewer') => waitingForYou({
    me: { userId: 'ngozi', role }, approvals: [approval({}), approval({ approverId: 'kemi' }), approval({ status: 'approved' })],
    requests: [{ ...ws.requests[0]!, status: 'quoted' }, { ...ws.requests[0]!, status: 'active' }], findings: [{ ...ws.findings[0]!, status: 'proposed' }, { ...ws.findings[0]!, status: 'testing' }],
  }).count;
  it('counts only what this person can say yes to', () => {
    expect([waiting('owner'), waiting('admin'), waiting('viewer')]).toEqual([3, 2, 0]);
  });
  it('knows who else could agree to something', () => {
    const members = (['owner', 'admin', 'viewer', 'contributor'] as const).map((role) => ({ userId: role, role, name: role, email: `${role}@example.test`, personId: null, joinedAt: '' }));
    expect(approversFor({ me: { userId: 'owner', role: 'owner' }, members }).map((m) => m.userId)).toEqual(['admin']);
  });
});

describe('what is coming up', () => {
  it('lists dates in order, keeps overdue ones and leaves out the far future', () => {
    const list = comingUp(ws, SAMPLE_DAY);
    expect(list.length).toBeGreaterThan(0);
    expect(list.map((c) => c.on)).toEqual(list.map((c) => c.on).sort());
    expect(comingUp({ ...ws, assets: [asset({ renewsOn: '2099-01-01' })], people: [], access: [], backups: [], websites: [] }, SAMPLE_DAY)).toEqual([]);
  });
  it('says once when a domain runs out, unless the register already does', () => {
    const site = (id: string, host: string) => ({ id, host, domain: 'example.com', borrowed: false, code: '', proof: null, provedAt: null, steps: {}, found: [], addresses: [], facts: { expiresOn: addDays(SAMPLE_DAY, 12) }, watch: true, createdAt: '' });
    const quiet = { ...ws, assets: [], people: [], access: [], backups: [], websites: [site('web_1', 'example.com'), site('web_2', 'app.example.com')] };
    expect(comingUp(quiet, SAMPLE_DAY)).toEqual([expect.objectContaining({ on: addDays(SAMPLE_DAY, 12), text: 'example.com runs out' })]);
    expect(comingUp({ ...quiet, assets: [asset({ category: 'domain', renewsOn: addDays(SAMPLE_DAY, 12) })] }, SAMPLE_DAY)).toHaveLength(1);
  });
});

describe('account protection', () => {
  it('gives one next step for each account, worst first', () => {
    expect(protectionAdvice(asset({ twoStep: 'off', recovery: 'not_ready' }), ws)).toEqual({ tone: 'attention', action: 'Turn on two-step sign-in' });
    expect(protectionAdvice(asset({ twoStep: 'unknown' }), ws).tone).toBe('unverified');
    expect(protectionAdvice(asset({ recovery: 'unknown' }), ws).action).toBe('Review the recovery settings');
    expect(protectionAdvice(asset({ id: 'new', criticality: 'essential' }), ws).action).toBe('Confirm a second person can get in');
    expect(protectionAdvice(asset({ id: 'new', criticality: 'essential' }), { people: [ws.people[0]!], access: [] }).tone).toBe('good');
  });
  it('puts the mailbox at the top', () => {
    expect(byImportance([asset({ category: 'marketing', name: 'Ads' }), asset({ category: 'payments', name: 'Stripe' }), asset({ category: 'email', serviceId: 'slack', name: 'Slack' }), asset({ category: 'email', serviceId: 'gmail', name: 'Gmail' })]).map((a) => a.name)).toEqual(['Gmail', 'Stripe', 'Slack', 'Ads']);
  });
});
