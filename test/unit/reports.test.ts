import { describe, expect, it } from 'vitest';
import { mainCheck } from '../../src/shared/assessment/checks.ts';
import { addDays } from '../../src/shared/dates.ts';
import { answerIntent, assistantView, INTENTS, readReply } from '../../src/shared/assistant.ts';
import { buildReport, checkReport, REGISTER_COLUMNS, registerRows, REPORTS, toCsv, type ReportId } from '../../src/shared/reports.ts';
import { findSecrets } from '../../src/shared/secret-guard.ts';
import { deriveTasks } from '../../src/shared/tasks.ts';
import { emptyWorkspace, sampleWorkspace, today } from './helpers.ts';

const ids = Object.keys(REPORTS) as ReportId[];

describe('reports', () => {
  it.each(ids)('%s works with nothing recorded and with a full register', (id) => {
    for (const ws of [emptyWorkspace(), sampleWorkspace()]) {
      const report = buildReport(id, ws, today);
      expect(report.sections.length).toBeGreaterThan(0);
      const text = JSON.stringify(report);
      expect(text).not.toMatch(/undefined|\[object|NaN|Invalid Date/);
      for (const s of report.sections) for (const b of s.blocks) {
        if (b.type === 'table') for (const row of b.rows) expect(row, `${id}: ${s.title}`).toHaveLength(b.columns.length);
        if (b.type === 'table') expect(b.columns.reduce((n, c) => n + c.width, 0), `${id}: ${s.title}`).toBe(100);
      }
    }
  });
  it('says plainly that it is not a technical assessment', () => {
    expect(buildReport('action-plan', sampleWorkspace(), today).footer).toContain('not a technical security assessment');
    expect(checkReport(mainCheck, { 'domain-control': 'no' }, sampleWorkspace().business.context, today).footer).toContain('not a technical security assessment');
  });
  it('never claims an attack was prevented', () => {
    for (const id of ids) expect(JSON.stringify(buildReport(id, sampleWorkspace(), today)).toLowerCase()).not.toMatch(/attacks? (prevented|blocked|stopped)|fully protected|completely secure|100%/);
  });
  it('counts what was seen on a website in a month, and says so only while we still know', () => {
    const ws = emptyWorkspace();
    ws.websites = [{ id: 'web_1', host: 'example.com', domain: 'example.com', borrowed: false, code: '', proof: null, provedAt: null, steps: {}, found: [], addresses: [], facts: {}, watch: true, createdAt: `${addDays(today, -40)}T09:00:00.000Z` }];
    const problem = (n: number, seen: string, gone: string | null) => ({ id: `prb_${n}`, websiteId: 'web_1', rule: 'no-spf' as const, key: String(n), severity: 'medium' as const, place: '', more: [], firstSeenAt: `${seen}T09:00:00.000Z`, lastSeenAt: `${seen}T09:00:00.000Z`, fixedAt: gone && `${gone}T09:00:00.000Z`, acceptedAt: null, acceptedBy: '', acceptedNote: '' });
    ws.problems = [problem(1, today, null), problem(2, today, today), problem(3, addDays(today, -40), today)];
    const sites = (month: string) => buildReport('progress', ws, today, month).sections.find((s) => s.title === 'Your websites');
    expect(sites(today.slice(0, 7))?.blocks[0]).toMatchObject({ rows: [['example.com', '2', '2', '1']] });
    expect(sites('2020-01')).toBeUndefined();
    expect(JSON.stringify(buildReport('progress', ws, today))).not.toContain('We do not monitor your systems');
    // The ones that take in what we saw say so. The register is still only what somebody typed.
    for (const [id, both] of [['progress', true], ['action-plan', true], ['ownership', false]] as const) expect(buildReport(id, ws, today).footer.includes('what we could see of your websites')).toBe(both);
  });
  it('stops a name from running as a formula in a spreadsheet', () => {
    const ws = sampleWorkspace();
    ws.assets[0]!.name = '=HYPERLINK("https://bad.example","Open")';
    const csv = toCsv([REGISTER_COLUMNS, ...registerRows(ws, today)]);
    expect(csv).toContain(`"'=HYPERLINK(""https://bad.example"",""Open"")"`);
    for (const row of registerRows(ws, today)) expect(row).toHaveLength(REGISTER_COLUMNS.length);
  });
});

describe('the assistant’s built-in answers', () => {
  it.each(INTENTS.map((i) => [i.ask, i.id] as const))('%s', (_ask, id) => {
    for (const ws of [emptyWorkspace(), sampleWorkspace()]) {
      const a = answerIntent(id, ws, today);
      expect(a.text.join(' ').length).toBeGreaterThan(20);
      expect(JSON.stringify(a)).not.toMatch(/undefined|NaN/);
      for (const t of a.taskIds) expect(ws.tasks.some((x) => x.id === t)).toBe(true);
    }
  });
  it('names the account someone else holds', () => {
    expect(answerIntent('control', sampleWorkspace(), today).text[0]).toBe('No. Vercel hosting is held by someone else.');
  });
});

describe('what an AI model may see', () => {
  /** Put a marker in every place a person can type, then check none of them come out. */
  const marked = () => {
    const ws = sampleWorkspace();
    const seen: string[] = [];
    let n = 0;
    const keep = /^(id|.*Id|userId|ruleKey|key|area|status|kind|action|category|owner|twoStep|recovery|storage|criticality|verification|level|severity|answer|effort|plan|role|builtBy|link|service.*|.*At|.*On|stages|seenIn|people|scopes|decision|confirmedAt)$/;
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) return value.forEach(walk);
      if (!value || typeof value !== 'object') return;
      for (const [k, v] of Object.entries(value)) {
        if (typeof v === 'string' && !keep.test(k)) { const m = `MARK${++n}X`; (value as Record<string, unknown>)[k] = m; seen.push(m); }
        else if (k !== 'context') walk(v);
      }
    };
    walk(ws);
    ws.findings[0]!.service = 'MARKSERVICE';
    return { ws, seen: [...seen, 'MARKSERVICE'] };
  };
  it('contains nothing that anybody typed', () => {
    const { ws, seen } = marked();
    expect(seen.length).toBeGreaterThan(80);
    const text = assistantView(ws, today, true).lines.join('\n');
    expect(seen.filter((m) => text.includes(m))).toEqual([]);
    expect(text).not.toMatch(/MARK|@|https?:/);
  });
  it('keeps the names in the browser, behind references', () => {
    const view = assistantView(sampleWorkspace(), today, true);
    expect(view.refs.P3!.label).toBe('Alex Example');
    expect(view.lines.join('\n')).not.toContain('Alex');
    expect(view.lines.join('\n')).toContain('[P3] Developer');
  });
  it('can leave out which services are used', () => {
    const ws = sampleWorkspace();
    expect(assistantView(ws, today, true).lines.join('\n')).toContain('Supabase');
    expect(assistantView(ws, today, false).lines.join('\n')).not.toMatch(/Supabase|Stripe|GitHub|Vercel|Google Workspace account/);
  });
  it('knows that a website needs something doing, and not which website or what', () => {
    const at = `${today}T09:00:00.000Z`;
    const ws = sampleWorkspace();
    ws.websites = [{ id: 'web_1', host: 'shop.larkrise.example', domain: 'larkrise.example', borrowed: false, code: 'fs-1', proof: 'dns', provedAt: at, steps: { doors: { at, outcome: 'done', notes: [] } }, found: [{ id: 'supabase', name: 'Supabase', category: 'database', how: 'code' }], addresses: [{ name: 'old.larkrise.example', state: 'open' }], facts: {}, watch: true, createdAt: at }];
    ws.problems = [{ id: 'prb_1', websiteId: 'web_1', rule: 'open-file', key: '/.env', severity: 'critical', place: '/.env', more: ['settings'], firstSeenAt: at, lastSeenAt: at, fixedAt: null, acceptedAt: null, acceptedBy: null, acceptedNote: '' }];
    const job = deriveTasks(ws, today).find((t) => t.key === 'problem:prb_1')!;
    ws.tasks = [{ ...ws.tasks[0]!, id: 'tsk_1', ruleKey: job.key, title: job.title, why: job.why, steps: job.steps, priority: job.priority, assetId: null, personId: null, link: job.link, status: 'open' }];
    const view = assistantView(ws, today, true);
    const text = view.lines.join('\n');
    expect(text).toContain('[T1] open task: put right something our checker saw on one of their websites; urgent.');
    expect(text).toContain('Websites our checker looks at from outside: 1. Things it saw that nobody has dealt with yet: 1.');
    expect(text).not.toMatch(/larkrise|\.env|settings file|open-file/i);
    expect(view.refs.T1!.label).toBe(job.title);
  });
  it('has words of its own for every job about an account', () => {
    const ws = sampleWorkspace();
    const [base] = ws.assets;
    const as = (id: string, more: Partial<typeof base>) => ({ ...base!, id, name: id, ...more });
    ws.assets = [
      as('ast_1', { owner: 'other', hacked: { name: 'Larkrise', title: 'Larkrise', domain: 'larkrise.example', on: '2026-11-01', kinds: ['Passwords'], sure: true } }), as('ast_2', { twoStep: 'off' }), as('ast_3', { storage: 'elsewhere' }),
      as('ast_4', { recovery: 'not_ready' }), as('ast_5', { twoStep: 'unknown', recovery: 'unknown', storage: 'unknown' }), as('ast_6', { renewsOn: addDays(today, 3) }),
    ];
    const jobs = deriveTasks(ws, today).filter((t) => t.key.startsWith('asset:'));
    expect([...new Set(jobs.map((j) => j.key.split(':')[2]))].sort()).toEqual(['confirm', 'hacked', 'owner', 'recovery', 'renewal', 'storage', 'two-step']);
    ws.tasks = jobs.map((j, i) => ({ ...ws.tasks[0]!, id: `tsk_${i}`, ruleKey: j.key, title: j.title, why: j.why, steps: j.steps, priority: j.priority, assetId: j.assetId, personId: null, link: j.link, status: 'open' as const }));
    const text = assistantView(ws, today, true).lines.join('\n');
    expect(text).toContain('open task: act on a reported break-in at the provider for [A');
    expect(text).not.toMatch(/open task: a task|Larkrise/);
  });
  it('contains nothing the secret guard would stop', () => {
    expect(findSecrets(assistantView(sampleWorkspace(), today, true).lines.join('\n'))).toEqual([]);
  });
});

describe('reading a reply from the AI', () => {
  it('finds paragraphs and lists, and keeps a list’s own numbering', () => {
    expect(readReply('Start with [A1].\n\n1. Turn on two-step sign-in.\n2. Save the codes.\n   Keep them offline.\n\nThen:\n- rest\n- repeat')).toEqual([
      { list: null, start: 1, lines: ['Start with [A1].'] },
      { list: 'numbered', start: 1, lines: ['Turn on two-step sign-in.', 'Save the codes. Keep them offline.'] },
      { list: null, start: 1, lines: ['Then:'] },
      { list: 'dashed', start: 1, lines: ['rest', 'repeat'] },
    ]);
  });
  it('carries on counting after a paragraph interrupts the list', () => {
    expect(readReply('1. One\n\nA note.\n\n2. Two').at(-1)).toEqual({ list: 'numbered', start: 2, lines: ['Two'] });
  });
  it('hides a reference that has only half arrived, and leftover bold marks', () => {
    expect(readReply('Look at **this** [A')).toEqual([{ list: null, start: 1, lines: ['Look at this'] }]);
    expect(readReply('Look at [A1]')[0]!.lines[0]).toBe('Look at [A1]');
    expect(readReply('')).toEqual([]);
  });
});
