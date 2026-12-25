import { describe, expect, it } from 'vitest';
import { FINDING_FLOW, FINDING_MOVES, FINDING_STATUS, FINDING_STEPS, findingTurn, REQUEST_MOVES, requestInput } from '../../src/shared/model.ts';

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
