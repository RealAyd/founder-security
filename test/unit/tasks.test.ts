import { describe, expect, it } from 'vitest';
import type { Asset, Person } from '../../src/shared/model.ts';
import { planOffboarding } from '../../src/shared/offboarding.ts';
import { scenarioStates } from '../../src/shared/recovery.ts';
import { areaStates, assetState, credentialDone, deriveTasks, known, reviewDue, reviewState, stageLabel, stagesFor, suggestAction } from '../../src/shared/tasks.ts';
import type { SiteProblem, Website } from '../../src/shared/watch/types.ts';
import { emptyWorkspace, id, sampleWorkspace, today } from './helpers.ts';

const base = sampleWorkspace().assets[0]!;
const make = (a: Partial<Asset>): Asset => ({ ...base, id: id('ast', 50), name: 'Test account', serviceId: null, category: 'hosting', renewsOn: null, ...a });
const keysFor = (a: Partial<Asset>) => { const ws = emptyWorkspace(); ws.assets = [make(a)]; return deriveTasks(ws, today).map((t) => t.key.split(':').at(-1)); };

describe('tasks from accounts', () => {
  it('asks for nothing when an account is in order', () => {
    expect(keysFor({})).toEqual([]);
    expect(assetState(make({}), today)).toBe('ok');
  });
  it('makes one task for each thing known to be wrong', () => {
    expect(keysFor({ owner: 'other', twoStep: 'off', storage: 'elsewhere', recovery: 'not_ready' }).sort()).toEqual(['owner', 'recovery', 'storage', 'two-step']);
  });
  it('groups everything unknown into a single task instead of four', () => {
    const ws = emptyWorkspace();
    ws.assets = [make({ owner: 'unknown', twoStep: 'unknown', storage: 'unknown', recovery: 'unknown' })];
    const [task, ...rest] = deriveTasks(ws, today);
    expect(rest).toHaveLength(0);
    expect(task!.why).toContain('who the account belongs to, whether two-step sign-in is on, whether you could get back in');
  });
  it('raises a renewal as the date gets closer, and once it has passed', () => {
    expect(keysFor({ renewsOn: '2027-03-01' })).toEqual([]);
    expect(keysFor({ renewsOn: '2026-12-20' })).toEqual(['renewal']);
    const ws = emptyWorkspace();
    ws.assets = [make({ renewsOn: '2026-11-28' })];
    expect(deriveTasks(ws, today)[0]!.title).toContain('Check whether');
  });
  it('puts essential accounts ahead of useful ones', () => {
    const ws = emptyWorkspace();
    ws.assets = [make({ id: id('ast', 1), name: 'Newsletter', criticality: 'useful', twoStep: 'off' }), make({ id: id('ast', 2), name: 'Hosting', twoStep: 'off' })];
    expect(deriveTasks(ws, today).map((t) => t.title)).toEqual(['Turn on two-step sign-in for Hosting', 'Turn on two-step sign-in for Newsletter']);
  });
  it('treats an account in a founder’s own name as fine, not as a fault', () => {
    expect(keysFor({ owner: 'founder' })).toEqual([]);
  });
});

describe('the register replaces earlier answers', () => {
  it('drops the general domain advice once the domain account is recorded', () => {
    const ws = emptyWorkspace();
    ws.facts['domain-control'] = { answer: 'no', note: '', confirmedAt: today };
    expect(deriveTasks(ws, today).map((t) => t.key)).toEqual(['fact:domain-control']);
    ws.assets = [make({ category: 'domain' })];
    expect(deriveTasks(ws, today)).toEqual([]);
    expect(known(ws, 'domain-control', today)).toMatchObject({ answer: 'yes', from: 'register' });
  });
  it('believes the worst account when several match', () => {
    const ws = emptyWorkspace();
    ws.assets = [make({ id: id('ast', 1), category: 'domain' }), make({ id: id('ast', 2), category: 'domain', owner: 'other' })];
    expect(known(ws, 'domain-control', today)!.answer).toBe('no');
  });
});

describe('people and access', () => {
  const dev: Person = { id: id('per', 9), name: 'Dev Example', kind: 'developer', email: '', endsOn: null, notes: '', status: 'active', reviewedAt: null };
  const access = [{ id: id('acc', 9), personId: dev.id, assetId: base.id, level: 'admin' as const, endsOn: null, status: 'active' as const, reviewedAt: null }];
  it('moves from current to due to outstanding', () => {
    expect(reviewState(dev, [], today)).toBe('none');
    expect(reviewState(dev, access, today)).toBe('due');
    expect(reviewState({ ...dev, reviewedAt: '2026-11-20' }, access, today)).toBe('current');
    expect(reviewState({ ...dev, reviewedAt: '2026-08-25' }, access, today)).toBe('due');
    expect(reviewState({ ...dev, reviewedAt: '2026-06-01' }, access, today)).toBe('outstanding');
    expect(reviewState({ ...dev, reviewedAt: '2026-11-20' }, [{ ...access[0]!, endsOn: '2026-11-30' }], today)).toBe('outstanding');
  });
  it('never asks founders to review themselves, or for a review of someone with a leaving checklist', () => {
    expect(reviewState({ ...dev, kind: 'founder' }, access, today)).toBe('none');
    expect(reviewState({ ...dev, status: 'leaving' }, access, today)).toBe('none');
  });
  it('keeps access outstanding after a review until it is removed, without asking for the same review again', () => {
    const reviewed = { ...dev, reviewedAt: today };
    const ended = [{ ...access[0]!, endsOn: '2026-11-30' }];
    expect(reviewState(reviewed, ended, today)).toBe('outstanding');
    expect(reviewDue(reviewed, ended, today)).toBe(false);
    expect(reviewDue(dev, ended, today)).toBe(true);
    expect(reviewState(reviewed, [{ ...ended[0]!, status: 'removed' }], today)).toBe('none');
  });
  it('offers offboarding, not a pile of reviews, for someone about to leave', () => {
    const ws = emptyWorkspace();
    ws.assets = [base]; ws.people = [{ ...dev, endsOn: '2026-12-05' }]; ws.access = access;
    expect(deriveTasks(ws, today).map((t) => t.key)).toEqual([`person:${dev.id}:leaving`]);
  });
});

describe('what to do with a password or key', () => {
  it('replaces anything somebody else may hold a copy of, and only moves the rest', () => {
    for (const place of ['chat', 'ai', 'code', 'person'] as const) expect(suggestAction(['notes', place])).toBe('replace');
    expect(suggestAction(['notes', 'browser'])).toBe('transfer');
    expect(suggestAction([])).toBe('leave');
  });
  it('says what was checked, which depends on the job', () => {
    expect(stageLabel('confirm', 'verified')).toBe('Found out whose account it belongs to');
    expect(stageLabel('replace', 'verified')).toBe('Checked that everything still works');
  });
  it('always leaves deleting old copies until last', () => {
    for (const action of ['transfer', 'replace', 'revoke'] as const) expect(stagesFor({ action }).at(-1)).toBe('cleaned');
  });
});

describe('offboarding', () => {
  const ws = sampleWorkspace();
  const alex = ws.people.find((p) => p.name.startsWith('Alex'))!;
  const steps = planOffboarding(alex, ws);
  it('builds the list from what that person can reach', () => {
    const titles = steps.map((s) => s.title);
    expect(titles).toContain('Transfer Vercel hosting to the business');
    expect(titles).toContain('Remove Alex from GitHub');
    expect(titles).toContain('Remove Alex from Supabase database');
    expect(titles).toContain('Replace the Supabase secret key');
    expect(titles).toContain('Confirm the business holds the latest source code');
  });
  it('transfers ownership before it removes access, so nobody is locked out', () => {
    const first = (p: string) => steps.findIndex((s) => s.key.startsWith(p));
    expect(first('transfer:')).toBeLessThan(first('remove:'));
    expect(first('remove:')).toBeLessThan(first('replace:'));
  });
});

describe('credentials', () => {
  it('does not call a replaced secret finished until the old one is cancelled', () => {
    const c = sampleWorkspace().credentials[0]!;
    expect(stagesFor(c)).toEqual(['replaced', 'stored', 'verified', 'revoked', 'cleaned']);
    c.stages = { replaced: today, stored: today, verified: today, cleaned: today };
    expect(credentialDone(c)).toBe(false);
    c.stages.revoked = today;
    expect(credentialDone(c)).toBe(true);
  });
});

describe('area states', () => {
  it('starts with nothing recorded, and never guesses', () => {
    expect(areaStates(emptyWorkspace(), today).map((a) => a.status)).toEqual(['not_asked', 'not_asked', 'not_asked', 'not_asked', 'unverified', 'not_asked']);
  });
  it('keeps application security unverified until a review is delivered', () => {
    const ws = sampleWorkspace();
    expect(areaStates(ws, today).find((a) => a.area === 'application')!.status).toBe('unverified');
    ws.tasks = []; ws.requests[0]!.status = 'delivered';
    expect(areaStates(ws, today).find((a) => a.area === 'application')!.status).toBe('good');
  });
  it('marks an area with an urgent task as requiring attention', () => {
    expect(areaStates(sampleWorkspace(), today).find((a) => a.area === 'ownership')!.status).toBe('attention');
  });
});

describe('what we saw on a website', () => {
  const website = (n: number, host: string, domain = host): Website => ({ id: id('web', n), host, domain, borrowed: false, code: 'fs-1', proof: 'dns', provedAt: null, steps: { front: { at: '2026-12-01T09:00:00.000Z', outcome: 'done', notes: [] } }, found: [], addresses: [], facts: {}, watch: true, createdAt: '2026-12-01T09:00:00.000Z' });
  const problem = (n: number, site: Website, rule: SiteProblem['rule'], severity: SiteProblem['severity'], more: Partial<SiteProblem> = {}): SiteProblem => ({ id: id('prb', n), websiteId: site.id, rule, key: '', severity, place: '', more: [], firstSeenAt: '2026-12-01T09:00:00.000Z', lastSeenAt: '2026-12-01T09:00:00.000Z', fixedAt: null, acceptedAt: null, acceptedBy: null, acceptedNote: '', ...more });
  const shop = website(1, 'shop.co.uk');

  it('is a job if it matters, most serious first, and says which website', () => {
    const ws = { ...emptyWorkspace(), websites: [shop], problems: [problem(1, shop, 'no-dmarc', 'medium'), problem(2, shop, 'open-file', 'critical', { key: '/.env', place: '/.env', more: ['settings'] }), problem(3, shop, 'no-security-txt', 'low')] };
    const jobs = deriveTasks(ws, today);
    expect(jobs.map((j) => j.key)).toEqual([`problem:${id('prb', 2)}`, `problem:${id('prb', 1)}`]);
    expect(jobs[0]).toMatchObject({ resolve: null, link: `/app/websites/${shop.id}#${id('prb', 2)}`, why: expect.stringMatching(/^On shop\.co\.uk\. /) });
    expect(jobs[0]!.steps.length).toBeGreaterThan(0);
  });
  it('stops being a job once it’s put right, or somebody decides to leave it', () => {
    const ws = { ...emptyWorkspace(), websites: [shop], problems: [problem(1, shop, 'no-dmarc', 'medium', { fixedAt: '2026-12-02T09:00:00.000Z' }), problem(2, shop, 'no-https', 'high', { acceptedAt: '2026-12-02T09:00:00.000Z' })] };
    expect(deriveTasks(ws, today)).toEqual([]);
  });
  it('is one job for one domain, even if the first website’s copy was left as it is', () => {
    const app = website(2, 'app.shop.co.uk', 'shop.co.uk');
    const other = website(3, 'other.co.uk');
    const problems = [problem(1, shop, 'no-dmarc', 'medium'), problem(2, app, 'no-dmarc', 'medium'), problem(3, other, 'no-dmarc', 'medium')];
    const ws = { ...emptyWorkspace(), websites: [shop, app, other], problems };
    expect(deriveTasks(ws, today).map((j) => j.key).sort()).toEqual([`problem:${id('prb', 1)}`, `problem:${id('prb', 3)}`]);
    problems[0]!.acceptedAt = '2026-12-02T09:00:00.000Z';
    expect(deriveTasks(ws, today).map((j) => j.key)).toEqual([`problem:${id('prb', 3)}`]);
  });
  it('never counts as a review, however little is wrong', () => {
    const ws = { ...emptyWorkspace(), websites: [shop] };
    expect(areaStates(ws, today).find((a) => a.area === 'application')).toMatchObject({ status: 'unverified', note: 'Checked from outside, but not independently reviewed.' });
    const open = { ...ws, tasks: [{ ...sampleWorkspace().tasks[0]!, area: 'application' as const, status: 'open' as const, priority: 97 }] };
    expect(areaStates(open, today).find((a) => a.area === 'application')).toMatchObject({ status: 'attention' });
  });
});

describe('recovery scenarios', () => {
  it('leaves out questions that do not apply', () => {
    const ws = emptyWorkspace();
    ws.business.context = { builtBy: 'me', people: [], live: false, payments: false, mobile: false };
    const ids = scenarioStates(ws, today).flatMap((s) => s.items.map((i) => i.id));
    expect(ids).not.toContain('payments-emergency');
    expect(ids).not.toContain('cofounder-leaves');
  });
  it('does not claim readiness without answers', () => {
    expect(scenarioStates(emptyWorkspace(), today).every((s) => s.verdict === 'Not reviewed yet')).toBe(true);
  });
});
