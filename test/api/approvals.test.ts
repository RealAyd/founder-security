import { beforeAll, describe, expect, it } from 'vitest';
import { type Browser, emailsTo, type Founder, founder, join, must, rows, settle } from './world.ts';

/** An owner, two administrators and one account to talk about. */
let us: Founder;
let kemi: Browser;
let tunde: Browser;
let hosting: string;
const id: Record<string, string> = {};

beforeAll(async () => {
  us = await founder({ name: 'Harbour Works' });
  kemi = await join(us, 'admin');
  tunde = await join(us, 'admin');
  hosting = (await must(us.browser.post(`${us.at}/assets`, { name: 'Bluefin Hosting', category: 'hosting' }))).data.id;
  for (const m of (await us.workspace()).members) id[m.email] = m.userId;
}, 30_000);

const DETAILS = 'Move the hosting to the company account on Friday evening. We can move it back within an hour.';
const request = (from: Browser, to: Browser, over: object = {}) => from.post(`${us.at}/approvals`, { kind: 'service', assetId: hosting, details: DETAILS, approverId: id[to.email], ...over });
const ask = async (from: Browser, to: Browser, over: object = {}) => (await must(request(from, to, over))).data.id as string;
const answer = (who: Browser, approval: string, body: object = { answer: 'approved' }) => who.post(`${us.at}/approvals/${approval}/answer`, body);
const find = async (approval: string) => (await us.workspace()).approvals.find((a) => a.id === approval)!;
const told = async (who: Browser) => (await must(who.get(`${us.at}/notifications`))).data.notifications as { title: string; body: string }[];

describe('asking somebody else to approve a change', () => {
  it('keeps what was asked, who agreed and when', async () => {
    const approval = await ask(tunde, us.browser);
    expect(await find(approval)).toMatchObject({ status: 'waiting', kind: 'service', assetId: hosting, assetName: 'Bluefin Hosting', details: DETAILS, askedBy: 'The admin', approver: 'Ngozi', closedAt: null });
    expect((await told(us.browser))[0]).toMatchObject({ title: 'The admin wants your approval', body: 'Switching off an important service (Bluefin Hosting)' });

    await must(answer(us.browser, approval, { answer: 'approved', note: 'Tell me when it’s done.' }));
    const done = await find(approval);
    expect(done).toMatchObject({ status: 'approved', approver: 'Ngozi', note: 'Tell me when it’s done.' });
    expect(Date.now() - Date.parse(done.closedAt!)).toBeLessThan(60_000);
    expect((await told(tunde))[0]).toMatchObject({ title: 'Ngozi approved your request' });

    const record = (await must(us.browser.get(`${us.at}/record`))).data.entries as { action: string; email: string; subject: string }[];
    expect(record.filter((e) => e.action.startsWith('approval.')).map((e) => [e.email, e.action, e.subject])).toEqual([
      [us.browser.email, 'approval.approved', 'Switching off an important service (Bluefin Hosting)'],
      [tunde.email, 'approval.ask', 'Switching off an important service (Bluefin Hosting)'],
    ]);
  });

  it('still says which account it was about once that account has gone', async () => {
    const old = (await must(us.browser.post(`${us.at}/assets`, { name: 'Old hosting', category: 'hosting' }))).data.id;
    const approval = await ask(tunde, us.browser, { assetId: old });
    await must(us.browser.del(`${us.at}/assets/${old}`));
    await must(answer(us.browser, approval));
    expect(await find(approval)).toMatchObject({ status: 'approved', assetId: null, assetName: 'Old hosting' });
    expect((await told(tunde))[0]!.body).toBe('Switching off an important service (Old hosting)');
  });

  it('sends emails that don’t say what it’s about', async () => {
    const approval = await ask(kemi, tunde);
    await must(answer(tunde, approval));
    await settle();
    const [asked, answered] = [emailsTo(tunde.email).at(-1)!, emailsTo(kemi.email).at(-1)!];
    expect([asked.subject, answered.subject]).toEqual(['Someone wants your approval', 'Your request has been answered']);
    for (const mail of [asked, answered]) for (const hidden of ['Bluefin', 'hosting', 'Switching', 'Friday', 'Harbour', 'approved your']) expect(`${mail.subject} ${mail.text}`, hidden).not.toContain(hidden);
  });

  it('only goes to somebody who can approve things here', async () => {
    const viewer = await join(us, 'viewer');
    const helper = await join(us, 'contributor');
    const stranger = (await founder()).browser;
    const all = await rows<{ id: string; email: string }>('select id, email from users');
    for (const who of [viewer, helper, stranger]) {
      const res = await request(tunde, who, { approverId: all.find((u) => u.email === who.email)!.id });
      expect([res.status, res.data.error.code]).toEqual([422, 'unknown_reference']);
    }
    expect((await request(tunde, us.browser, { approverId: null })).data.error.fields.approverId).toBe('Choose who to ask.');
    expect((await request(tunde, us.browser, { kind: null })).data.error.fields.kind).toBe('Choose what kind of change it is.');
  });

  it('never holds a password or key', async () => {
    const res = await request(tunde, us.browser, { details: 'The new password: Hunter22-Summer!9' });
    expect([res.status, res.data.error.code]).toEqual([422, 'secret']);
  });
});

describe('answering', () => {
  it('can’t be done by the person who asked, or by anybody but the person they asked', async () => {
    for (const who of [us.browser, tunde]) {
      const res = await request(who, who);
      expect([res.status, res.data.error.message]).toEqual([422, 'Choose somebody other than yourself.']);
    }
    const approval = await ask(tunde, kemi);
    // Not even an owner can say yes on somebody else's behalf.
    for (const who of [tunde, us.browser]) expect((await answer(who, approval)).data.error.message).toBe('Only the person who was asked can answer this.');
    expect((await find(approval)).status).toBe('waiting');
  });

  it('needs proof that it’s still them', async () => {
    const approval = await ask(us.browser, kemi);
    await kemi.becomeStale();
    expect((await answer(kemi, approval)).data.error.code).toBe('confirm_identity');
    expect((await find(approval)).status).toBe('waiting');
    await kemi.signIn(kemi.email);
    await must(answer(kemi, approval));
  });

  it('has to say why it’s a no', async () => {
    const approval = await ask(tunde, us.browser);
    const res = await answer(us.browser, approval, { answer: 'declined', note: '  ' });
    expect([res.status, res.data.error.fields.note]).toEqual([422, 'Say why, so they know what to change.']);
    await must(answer(us.browser, approval, { answer: 'declined', note: 'Not on a Friday.' }));
    expect(await find(approval)).toMatchObject({ status: 'declined', note: 'Not on a Friday.' });
    expect((await told(tunde))[0]!.title).toBe('Ngozi turned down your request');
  });

  it('can only happen once, even if two answers arrive together', async () => {
    const approval = await ask(tunde, us.browser);
    const answers = async () => (await rows('select id from audit_log where business_id = ? and action in (?, ?)', us.bid, 'approval.approved', 'approval.declined')).length;
    const before = await answers();
    const both = await Promise.all([answer(us.browser, approval), answer(us.browser, approval, { answer: 'declined', note: 'No.' })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const { status, closedAt } = await find(approval);
    expect((await answer(us.browser, approval)).data.error.code).toBe('already_done');
    expect((await tunde.post(`${us.at}/approvals/${approval}/withdraw`)).data.error.code).toBe('already_done');
    expect(await find(approval)).toMatchObject({ status, closedAt });
    expect(await answers()).toBe(before + 1);
  });

  it('stops working for somebody who can no longer approve things', async () => {
    const ife = await join(us, 'admin');
    const me = (await us.workspace()).members.find((m) => m.email === ife.email)!.userId;
    const approval = await ask(tunde, ife, { approverId: me });
    await must(us.browser.patch(`${us.at}/members/${me}`, { role: 'viewer' }));
    expect((await answer(ife, approval)).data.error.code).toBe('not_allowed');
    // What was asked, and of whom, is still there after they've gone.
    await must(us.browser.del(`${us.at}/members/${me}`));
    expect(await find(approval)).toMatchObject({ status: 'waiting', approver: 'The admin', details: DETAILS });
  });
});

describe('withdrawing', () => {
  it('is for the person who asked, or an owner', async () => {
    const first = await ask(tunde, us.browser);
    expect((await kemi.post(`${us.at}/approvals/${first}/withdraw`)).data.error.code).toBe('not_allowed');
    await must(tunde.post(`${us.at}/approvals/${first}/withdraw`));
    expect(await find(first)).toMatchObject({ status: 'withdrawn' });
    expect((await answer(us.browser, first)).data.error.code).toBe('already_done');

    const second = await ask(tunde, kemi);
    await must(us.browser.post(`${us.at}/approvals/${second}/withdraw`));
    expect((await find(second)).status).toBe('withdrawn');
  });
});
