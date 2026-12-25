import { describe, expect, it } from 'vitest';
import { businessInput, day, evidenceInput, FINDING_FLOW, FINDING_MOVES, FINDING_STATUS, FINDING_STEPS, findingTurn, personName, proofInput, REQUEST_MOVES, requestInput, requestMoves } from '../../src/shared/model.ts';

type Status = keyof typeof FINDING_STATUS;

describe('asking for professional help', () => {
  const ask = { projectId: null, scopes: [], details: 'We store photos of customers’ homes.', timing: '' };
  it('needs something to look at before it is a review', () => {
    const wrong = requestInput.safeParse({ ...ask, kind: 'review' });
    expect(wrong.error?.issues[0]).toMatchObject({ path: ['scopes'], message: 'Choose at least one thing for us to look at.' });
    expect(requestInput.safeParse({ ...ask, kind: 'review', scopes: ['database'] }).success).toBe(true);
    expect(requestInput.safeParse({ ...ask, kind: 'vault' }).success).toBe(true);
  });
  it('can only become active from "authorised", which our side cannot set', () => {
    const into = (to: string) => Object.entries(REQUEST_MOVES).filter(([, next]) => (next as string[]).includes(to)).map(([from]) => from);
    expect(into('authorised')).toEqual([]);
    expect(into('active').sort()).toEqual(['authorised', 'delivered']);
  });
  it('can’t be called off while we’re holding money for it', () => {
    const next = (status: 'authorised' | 'active' | 'delivered', paidAt: string | null, quotePence = 49900) => requestMoves({ status, paidAt, quotePence });
    const day = '2026-12-01T09:00:00.000Z';
    expect([next('authorised', null), next('active', null)]).toEqual([['active', 'closed'], ['delivered', 'closed']]);
    expect([next('authorised', day), next('active', day)]).toEqual([['active'], ['delivered']]);
    expect(next('delivered', day)).toContain('closed');
    // The session that comes with a plan has no price of its own.
    expect(next('authorised', day, 0)).toContain('closed');
  });
});

describe('what people can call themselves and their business', () => {
  const context = { builtBy: 'me', people: [], live: true, payments: false, mobile: false };
  const accepted = (name: string) => [personName.safeParse(name).success, businessInput.safeParse({ name, context }).success];
  it('allows any ordinary name, in any language', () => {
    for (const name of ['Ẹniọlá Ọláìyá', 'O’Neill & Sons Ltd.', 'محمد', '山田 太郎', 'Site.co', 'Awww.', 'R/GA: London', '  Larkrise  ']) expect(accepted(name), name).toEqual([true, true]);
  });
  it('allows nothing that could be a link, or change how the words around it are read', () => {
    for (const name of ['Go to https://evil.example', 'HTTP://evil.example', 'www.evil.example', 'One\nTwo', 'One\u2028Two', 'gnp.\u202Eexe', '\u2066hidden\u2069', 'Bell\u0007', '   ', 'x'.repeat(81)]) expect(accepted(name), JSON.stringify(name)).toEqual([false, false]);
  });
});

describe('dates and links', () => {
  it('takes only days that exist', () => {
    for (const real of ['2026-12-31', '2028-02-29']) expect(day.safeParse(real).success, real).toBe(true);
    for (const wrong of ['2026-99-99', '2026-02-30', '2027-02-29', '31/12/2026', '2026-1-1', '2026-12-31T00:00:00Z', '']) expect(day.safeParse(wrong).success, wrong).toBe(false);
  });
  it('takes only secure links, and needs something to show for evidence', () => {
    expect(proofInput.parse({})).toEqual({ note: '', url: '' });
    expect(proofInput.safeParse({ url: 'https://example.test/a' }).success).toBe(true);
    for (const url of ['http://example.test/a', 'javascript:alert(1)', 'https://me@example.test', 'https://a b']) expect(proofInput.safeParse({ url }).success, url).toBe(false);
    expect(evidenceInput.safeParse({}).success).toBe(false);
  });
});

describe('fixing a finding', () => {
  it('always knows whose turn it is, and stops when it is checked or accepted', () => {
    expect(Object.fromEntries((Object.keys(FINDING_STATUS) as Status[]).map((s) => [s, findingTurn(s)]))).toEqual({
      confirmed: 'us', proposed: 'you', approved: 'you', testing: 'us', verified_test: 'you', released: 'us', verified: null, accepted: null,
    });
  });
  it('can only be called fixed by our reviewer, after a second check on the live application', () => {
    const into = (Object.keys(FINDING_MOVES) as Status[]).flatMap((from) => FINDING_MOVES[from].filter((m) => m.to === 'verified').map((m) => ({ from, by: m.by, needs: m.needs })));
    expect(into).toEqual([{ from: 'released', by: 'us', needs: 'verification' }]);
  });
  it('explains every step of the way', () => {
    for (const step of FINDING_FLOW) expect(FINDING_STEPS[step], step).toHaveLength(2);
  });
});
