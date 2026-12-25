import { describe, expect, it } from 'vitest';
import { CHECKS, RACK_QUESTIONS } from '../../src/shared/assessment/checks.ts';
import { cleanAnswers, evaluate, notAsked, questionsFor, type Answers } from '../../src/shared/assessment/engine.ts';
import { QUESTIONS, question, type QuestionId } from '../../src/shared/assessment/questions.ts';
import { AREA_IDS, AREAS, EMPTY_CONTEXT, type Context } from '../../src/shared/assessment/types.ts';
import { checkReport } from '../../src/shared/reports.ts';

const everyone: Context = { builtBy: 'cofounder', people: ['cofounder', 'developer', 'employees'], live: true, payments: true, mobile: true };
const answerAll = (ids: readonly QuestionId[], pick: (id: QuestionId) => 'yes' | 'no' | 'unsure'): Answers => Object.fromEntries(ids.map((i) => [i, pick(i)]));
const opposite = (id: QuestionId) => (question(id).good === 'yes' ? 'no' : 'yes');

describe('the question bank', () => {
  it('gives every gap what the brief promised: problem, why, how, effort and help', () => {
    for (const q of QUESTIONS) {
      expect(q.gap.title, q.id).toBeTruthy();
      expect(q.gap.problem.length, q.id).toBeGreaterThan(20);
      expect(q.gap.unsure.length, q.id).toBeGreaterThan(15);
      expect(q.gap.why.length, q.id).toBeGreaterThan(20);
      expect(q.gap.steps.length, q.id).toBeGreaterThanOrEqual(2);
      expect(q.gap.effort, q.id).toBeTruthy();
      expect(q.gap.help, q.id).toBeTruthy();
    }
  });
  it('has no repeated ids, and every check uses real questions once', () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    for (const c of CHECKS) {
      expect(new Set(c.questions).size, c.id).toBe(c.questions.length);
      for (const q of c.questions) expect(() => question(q), `${c.id}: ${q}`).not.toThrow();
    }
  });
  it('covers the six areas in the main check', () => {
    expect(new Set(CHECKS[0]!.questions.map((q) => question(q).area))).toEqual(new Set(AREA_IDS));
  });
  it('lets the home page rack answer six questions the main check asks or can use', () => {
    for (const q of Object.values(RACK_QUESTIONS)) expect(question(q).good).toBe('yes');
  });
});

describe('adapting to the person', () => {
  it('does not ask a solo founder about co-founders or developers', () => {
    const ids = questionsFor(CHECKS[0]!.questions, EMPTY_CONTEXT).map((q) => q.id);
    expect(ids).not.toContain('cofounder-leaves');
    expect(ids).not.toContain('release-alone');
    expect(ids.length).toBeLessThan(questionsFor(CHECKS[0]!.questions, everyone).length);
  });
  it('keeps every check short enough to finish in about three minutes', () => {
    for (const c of CHECKS) expect(questionsFor(c.questions, everyone).length, c.id).toBeLessThanOrEqual(26);
  });
});

describe('results', () => {
  const main = CHECKS[0]!.questions;
  it('never says an application is secure, whatever the answers', () => {
    for (const c of CHECKS) {
      const best = evaluate(answerAll(c.questions, (q) => question(q).good), everyone, c.questions);
      const app = best.areas.find((a) => a.area === 'application')!;
      expect(['unverified', 'not_asked'], c.id).toContain(app.status);
    }
  });
  it('gives good areas and no actions when everything is in place', () => {
    const r = evaluate(answerAll(main, (q) => question(q).good), everyone, main);
    expect(r.gaps).toHaveLength(0);
    expect(r.areas.filter((a) => a.area !== 'application').every((a) => a.status === 'good')).toBe(true);
  });
  it('puts the three most serious gaps first', () => {
    const r = evaluate(answerAll(main, opposite), everyone, main);
    expect(r.top).toHaveLength(3);
    const weights = r.gaps.map((g) => g.priority);
    expect([...weights].sort((a, b) => b - a)).toEqual(weights);
    expect(r.areas.find((a) => a.area === 'ownership')!.status).toBe('attention');
  });
  it('treats "not sure" as something to confirm, not as a failure', () => {
    const r = evaluate({ 'domain-control': 'unsure' }, everyone, main);
    expect(r.areas.find((a) => a.area === 'ownership')!.status).toBe('improve');
    expect(r.gaps[0]!.certainty).toBe('unsure');
  });
  it('says so when an area was not asked about', () => {
    expect(evaluate({ 'domain-control': 'yes' }, everyone, main).areas.find((a) => a.area === 'credentials')!.status).toBe('not_asked');
  });
  it('names what it left out, on the page and in the PDF, so a missing row isn’t taken for good news', () => {
    for (const c of CHECKS) for (const who of [everyone, EMPTY_CONTEXT]) {
      const answers = answerAll(questionsFor(c.questions, who).map((q) => q.id as QuestionId), opposite);
      const r = evaluate(answers, who, c.questions);
      const missing = r.areas.filter((a) => a.status === 'not_asked');
      const [standing] = checkReport(c, answers, who).sections;
      expect(standing!.blocks[0], c.id).toMatchObject({ rows: { length: AREA_IDS.length - missing.length } });
      expect(standing!.blocks.slice(1), c.id).toEqual(missing.length ? [{ type: 'text', text: notAsked(r) }] : []);
      for (const a of missing) expect(notAsked(r), c.id).toContain(AREAS[a.area].label.toLowerCase());
    }
    const alone = answerAll(main, opposite);
    expect(notAsked(evaluate(alone, EMPTY_CONTEXT, main))).toBe('We didn’t ask about developer access, so this says nothing about it.');
    expect(notAsked(evaluate(alone, everyone, main))).toBe('');
  });
  it('drops anything that is not a known question and answer', () => {
    expect(cleanAnswers({ 'domain-control': 'yes', 'mfa-email': '<script>', nonsense: 'yes', __proto__: { a: 1 } })).toEqual({ 'domain-control': 'yes' });
    expect(cleanAnswers('hello')).toEqual({});
  });
});
