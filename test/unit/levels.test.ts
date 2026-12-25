import { describe, expect, it } from 'vitest';
import { areaStanding, evaluate } from '../../src/shared/assessment/engine.ts';
import { CHECKS } from '../../src/shared/assessment/checks.ts';
import { question } from '../../src/shared/assessment/questions.ts';
import { type Context, standing, STATUS } from '../../src/shared/assessment/types.ts';
import { HIGH, LEVELS, levelOf, MEDIUM, pressing, URGENT } from '../../src/shared/levels.ts';
import { type Asset, SEVERITIES, type Task } from '../../src/shared/model.ts';
import { type Breach, levelOfBreach } from '../../src/shared/personal/breaches.ts';
import { buildReport } from '../../src/shared/reports.ts';
import { areaStates, assetStanding, deriveTasks } from '../../src/shared/tasks.ts';
import type { SiteProblem, Website } from '../../src/shared/watch/types.ts';
import { emptyWorkspace, id, sampleWorkspace, today } from './helpers.ts';

/* How serious something is gets said in four words, and the same four everywhere. */

describe('one ladder', () => {
  it('has four words, and a problem on a website uses them', () => {
    expect(Object.values(LEVELS)).toEqual(['Urgent', 'High', 'Medium', 'Low']);
    expect(SEVERITIES).toBe(LEVELS);
  });

  it('puts a score on the right rung', () => {
    expect([100, URGENT, URGENT - 1, HIGH, HIGH - 1, MEDIUM, MEDIUM - 1, 0].map(levelOf)).toEqual(['critical', 'critical', 'high', 'high', 'medium', 'medium', 'low', 'low']);
  });

  it('counts what can’t wait, in the words that are on the tasks', () => {
    expect(pressing([99, 95, 85, 70, 40])).toBe('2 urgent and 1 high');
    expect(pressing([85, 81])).toBe('2 high');
    expect(pressing([97])).toBe('1 urgent');
    expect(pressing([70, 40])).toBe('');
  });
});

describe('a task about a website', () => {
  const site: Website = { id: id('web', 1), host: 'shop.co.uk', domain: 'shop.co.uk', borrowed: false, code: 'fs-1', proof: 'dns', provedAt: null, steps: { front: { at: '2026-12-01T09:00:00.000Z', outcome: 'done', notes: [] } }, found: [], addresses: [], facts: {}, watch: true, createdAt: '2026-12-01T09:00:00.000Z' };
  const problem = (n: number, rule: SiteProblem['rule'], severity: SiteProblem['severity']): SiteProblem => ({ id: id('prb', n), websiteId: site.id, rule, key: `${n}`, severity, place: '/.env', more: ['settings'], firstSeenAt: '2026-12-01T09:00:00.000Z', lastSeenAt: '2026-12-01T09:00:00.000Z', fixedAt: null, acceptedAt: null, acceptedBy: null, acceptedNote: '' });

  it('is as serious on the action plan as the problem is on the website’s page', () => {
    const problems = [problem(1, 'open-file', 'critical'), problem(2, 'no-https', 'high'), problem(3, 'no-dmarc', 'medium')];
    const jobs = deriveTasks({ ...emptyWorkspace(), websites: [site], problems }, today);
    expect(jobs.map((j) => [j.key, levelOf(j.priority)])).toEqual(problems.map((p) => [`problem:${p.id}`, p.severity]));
  });
});

describe('an area', () => {
  it('says how serious the worst thing in it is', () => {
    expect(standing('attention', 97)).toEqual({ tone: 'attention', word: 'Urgent' });
    expect(standing('attention', 85)).toEqual({ tone: 'attention', word: 'High' });
    expect(standing('improve', 70)).toEqual({ tone: 'improve', word: 'Medium' });
    expect(standing('improve', 45)).toEqual({ tone: 'unverified', word: 'Low' });
  });

  it('keeps its own words when there’s nothing to do, or nothing we can tell', () => {
    for (const status of ['good', 'unverified', 'not_asked'] as const) expect(standing(status, 0)).toEqual({ tone: status, word: STATUS[status].label });
    expect([STATUS.good.label, STATUS.unverified.label, STATUS.not_asked.label]).toEqual(['Good', 'Unverified', 'Not covered']);
  });

  it('never looks worse, or better, than how it was judged', () => {
    // Somebody who isn't sure about the most serious question has a lot to find out. That isn't the same as knowing it's wrong.
    expect(standing('improve', 99).word).toBe('Medium');
    expect(standing('attention', 10).word).toBe('High');
  });

  it('agrees with the tasks behind it, in a business’s own records', () => {
    const ws = sampleWorkspace();
    for (const a of areaStates(ws, today)) {
      const mine = ws.tasks.filter((t) => (t.status === 'open' || t.status === 'waiting') && t.area === a.area);
      expect(a.worst).toBe(Math.max(0, ...mine.map((t) => t.priority)));
      expect(a.pressing).toBe(mine.filter((t) => t.priority >= HIGH).length);
      if (mine.length && a.status !== 'unverified') expect(standing(a.status, a.worst).word).toBe(LEVELS[levelOf(a.worst)]);
    }
  });

  it('agrees with the answers behind it, for somebody who hasn’t signed up', () => {
    const main = CHECKS[0]!.questions;
    const everyone: Context = { live: true, payments: true, mobile: true, builtBy: 'developer', people: ['cofounder', 'developer', 'employees'] };
    const worst = evaluate(Object.fromEntries(main.map((q) => [q, question(q).good === 'yes' ? 'no' : 'yes'])), everyone, main);
    const words = worst.areas.filter((a) => a.status === 'attention').map((a) => areaStanding(a).word);
    expect(words.length).toBeGreaterThan(0);
    for (const w of words) expect(['Urgent', 'High']).toContain(w);
    const fine = evaluate(Object.fromEntries(main.map((q) => [q, question(q).good])), everyone, main);
    expect(new Set(fine.areas.filter((a) => a.area !== 'application').map((a) => areaStanding(a).word))).toEqual(new Set(['Good']));
  });
});

describe('an account', () => {
  const asset: Asset = { ...sampleWorkspace().assets[0]!, owner: 'business', ownerPersonId: null, twoStep: 'on', recovery: 'ready', storage: 'vault', renewsOn: null };
  const task = (priority: number, assetId = asset.id): Pick<Task, 'assetId' | 'priority'> => ({ assetId, priority });

  it('shows the worst thing that’s open on it', () => {
    expect(assetStanding(asset, [task(72), task(96), task(99, 'ast_other')], today)).toEqual({ kind: 'critical', word: 'Urgent' });
    expect(assetStanding(asset, [task(85)], today)).toEqual({ kind: 'high', word: 'High' });
    expect(assetStanding(asset, [task(72)], today)).toEqual({ kind: 'medium', word: 'Medium' });
  });

  it('says so when nothing’s open: in order, details missing, or left as it is', () => {
    expect(assetStanding(asset, [], today)).toEqual({ kind: 'ok', word: 'In order' });
    expect(assetStanding({ ...asset, twoStep: 'unknown' }, [], today)).toEqual({ kind: 'confirm', word: 'Details to confirm' });
    // Two-step sign-in is off, and somebody has closed the task about it. That isn't the same as being in order.
    expect(assetStanding({ ...asset, twoStep: 'off' }, [], today)).toEqual({ kind: 'left', word: 'Left as it is' });
  });
});

describe('a leak', () => {
  const leak = (more: Partial<Breach>): Breach => ({ name: 'Petal', title: 'Petal', domain: 'petal.example', on: '2024-03-11', added: '2024-04-01', people: 1000, kinds: ['Email addresses'], source: 'company', sure: true, quiet: false, ...more });

  it('uses the same four words', () => {
    expect(levelOfBreach(leak({ source: 'malware' }))).toBe('critical');
    expect(levelOfBreach(leak({ kinds: ['Email addresses', 'Passwords'] }))).toBe('high');
    expect(levelOfBreach(leak({ source: 'spam' }))).toBe('low');
    expect(levelOfBreach(leak({}))).toBe('low');
  });
});

describe('the action plan as a report', () => {
  it('uses the words that are on the screen', () => {
    const report = buildReport('action-plan', sampleWorkspace(), today);
    const standings = report.sections.find((s) => s.title === 'Where you stand')!.blocks[0]!;
    const words = standings.type === 'table' ? standings.rows.map((r) => r[1]) : [];
    expect(words.length).toBe(6);
    for (const w of words) expect(['Urgent', 'High', 'Medium', 'Low', 'Good', 'Unverified', 'Not covered']).toContain(w);
    expect(JSON.stringify(report)).not.toMatch(/Requires attention|Improvements required|Action needed|Critical/);
  });
});
