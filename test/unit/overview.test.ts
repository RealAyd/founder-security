import { describe, expect, it } from 'vitest';
import type { Asset } from '../../src/shared/model.ts';
import { comingUp, rackKeys, rackSummary } from '../../src/shared/overview.ts';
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

describe('what is coming up', () => {
  it('lists dates in order, keeps overdue ones and leaves out the far future', () => {
    const list = comingUp(ws, SAMPLE_DAY);
    expect(list.length).toBeGreaterThan(0);
    expect(list.map((c) => c.on)).toEqual(list.map((c) => c.on).sort());
    expect(comingUp({ ...ws, assets: [asset({ renewsOn: '2099-01-01' })], people: [], access: [], backups: [] }, SAMPLE_DAY)).toEqual([]);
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
