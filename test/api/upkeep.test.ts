import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { everyMorning } from '../../src/worker/daily.ts';
import { Browser, db, emailsTo, founder, inbox, join, lastCode, must, rows, unique } from './world.ts';

const DAY = 86_400_000;
const day = (offset: number, from = Date.now()) => new Date(from + offset * DAY).toISOString().slice(0, 10);
/** The next Monday after today, at six in the morning. */
const monday = (() => { const d = new Date(Date.now() + DAY); while (d.getUTCDay() !== 1) d.setTime(d.getTime() + DAY); d.setUTCHours(6, 0, 0, 0); return d.getTime(); })();
const tuesday = monday + DAY;
/** Far enough ahead to be nothing today, and near enough to matter by that Tuesday. */
const soon = 29;

describe('each morning', () => {
  it('turns dates into tasks and reminders, once, without saying what they are about', async () => {
    const who = await founder({ name: 'Marigold Ltd' });
    await must(who.browser.post(`${who.at}/assets`, { name: 'Marigold domain', category: 'domain', owner: 'business', twoStep: 'on', recovery: 'ready', storage: 'vault', renewsOn: day(soon, tuesday) }));
    const viewer = await join(who, 'viewer');
    const renewals = () => rows(`select status from tasks where business_id = ? and rule_key like '%:renewal'`, who.bid);
    expect(await renewals()).toEqual([]);

    inbox.length = 0;
    await everyMorning(env, tuesday);
    expect(await renewals()).toEqual([{ status: 'open' }]);
    const mail = emailsTo(who.browser.email);
    expect(mail).toHaveLength(1);
    expect(`${mail[0]!.subject} ${mail[0]!.text}`).not.toMatch(/marigold|domain/i);
    expect(emailsTo(viewer.email)).toEqual([]);
    expect(await rows('select title from notifications where business_id = ?', who.bid)).toHaveLength(1);

    inbox.length = 0;
    const again = await everyMorning(env, tuesday);
    expect(again.businesses).toBe(0);
    expect(inbox).toEqual([]);
  });

  it('sends a weekly count on Mondays, only to managers who want it', async () => {
    const who = await founder();
    await must(who.browser.post(`${who.at}/assets`, { name: 'Host', category: 'hosting', twoStep: 'off', owner: 'other' }));
    const admin = await join(who, 'admin');
    await must(admin.patch(`${who.at}/preferences`, { emailReminders: false }));
    inbox.length = 0;
    await everyMorning(env, monday);
    const mine = emailsTo(who.browser.email).filter((m) => m.subject.startsWith('Your security plan'));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.subject).toMatch(/^Your security plan: \d+ tasks? open$/);
    expect(emailsTo(admin.email)).toEqual([]);
  });

  it('deletes what is no longer needed', async () => {
    const email = unique('old');
    await db.prepare(`insert into enquiries (id, kind, name, email, message, created_at) values ('enq_old', 'other', 'Old', ?, 'Hello', ?)`).bind(email, new Date(tuesday - 366 * DAY).toISOString()).run();
    await db.prepare(`insert into enquiries (id, kind, name, email, message, created_at) values ('enq_new', 'other', 'New', ?, 'Hello', ?)`).bind(email, new Date(tuesday - 100 * DAY).toISOString()).run();
    await must(new Browser().post('/api/auth/code', { email }));
    const signedIn = await new Browser().signIn();
    await everyMorning(env, tuesday + 40 * DAY);
    expect((await rows('select id from enquiries where email = ?', email)).map((r) => r.id)).toEqual(['enq_new']);
    expect(await rows('select email from login_codes where email = ?', email)).toEqual([]);
    expect(await rows('select id from sessions where user_id = (select id from users where email = ?)', signedIn.email)).toEqual([]);
  });

  it('takes back work given to someone who never accepted their invitation', async () => {
    const who = await founder();
    const invite = (await must(who.browser.post(`${who.at}/invites`, { email: unique('never'), role: 'contributor' }))).data.id;
    const task = (await must(who.browser.post(`${who.at}/tasks`, { title: 'Write the notes', area: 'continuity', assigneeId: invite }))).data.id;
    await everyMorning(env, Date.now() + 30 * DAY);
    expect(await rows('select id from invites where business_id = ?', who.bid)).toEqual([]);
    expect(await rows('select assignee_id from tasks where id = ?', task)).toEqual([{ assignee_id: null }]);
  });
});

describe('when something breaks', () => {
  afterEach(async () => { await db.exec('drop trigger if exists break_people'); await db.exec('drop trigger if exists break_enquiries'); });

  it('gives a reference, and logs nothing that anybody typed', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const who = await founder();
    await db.exec(`create trigger break_people before insert on people begin select raise(abort, 'broken for the test'); end`);
    await db.exec(`create trigger break_enquiries before insert on enquiries begin select raise(abort, 'broken for the test'); end`);
    const one = await who.browser.post(`${who.at}/people`, { name: 'Persimmon Vale', kind: 'developer', notes: 'Knows about the clocktower' });
    const two = await new Browser().post('/api/enquiries', { kind: 'consultation', name: 'Persimmon Vale', email: 'persimmon@example.test', message: 'It is about the clocktower' });
    for (const res of [one, two]) {
      expect(res.status).toBe(500);
      expect(res.data.error.code).toBe('unexpected');
      expect(JSON.stringify(res.data)).not.toMatch(/broken|sqlite|insert/i);
    }
    const log = errors.mock.calls.flat().join('\n');
    const ref = /reference: (\w{8})/.exec(two.data.error.message)![1]!;
    expect(log).toContain(ref);
    expect(log).toContain('broken for the test');
    expect(log).not.toMatch(/persimmon|clocktower/i);
    errors.mockRestore();
  });
});

describe('the open doors', () => {
  it('saves an enquiry, ignores robots that fill in the hidden field, and slows down repeats', async () => {
    const b = new Browser();
    const email = unique('enquirer');
    const enquiry = { kind: 'consultation', name: 'Bola', email, message: 'Can we talk about our app?' };
    expect((await b.post('/api/enquiries', enquiry)).data).toEqual({ ok: true });
    expect((await b.post('/api/enquiries', { ...enquiry, website: 'https://spam.example' })).data).toEqual({ ok: true });
    expect(await rows('select id from enquiries where email = ?', email)).toHaveLength(1);
    expect((await b.post('/api/enquiries', { ...enquiry, email: 'nope' })).data.error.fields).toHaveProperty('email');
    const replies = [];
    for (let i = 0; i < 6; i += 1) replies.push((await b.post('/api/enquiries', enquiry)).status);
    expect(replies.at(-1)).toBe(429);
  });

  it('answers a health check, and says "nothing here" for anything unknown', async () => {
    const b = new Browser();
    expect((await b.get('/api/health')).data).toEqual({ ok: true });
    for (const path of ['/api', '/api/nope', '/api/b', '/api/admin', '/api/staffx']) expect((await b.get(path)).status, path).toBe(404);
  });

  it('never lets a reply be stored, framed or read as something it is not', async () => {
    const { headers } = await new Browser().get('/api/me');
    expect(headers.get('cache-control')).toBe('no-store');
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('access-control-allow-origin')).toBeNull();
  });

  it('refuses bodies that are too large or are not what they say', async () => {
    const { browser: b, at } = await founder();
    expect((await b.post(`${at}/people`, { name: 'x'.repeat(400_000), kind: 'developer' })).status).toBe(413);
    expect((await b.send('POST', `${at}/people`, '{"name": ')).status).toBeGreaterThanOrEqual(400);
    expect((await b.send('POST', `${at}/people`, '{"name": ')).status).toBeLessThan(500);
    expect((await b.send('POST', `${at}/people`, '[]')).status).toBe(422);
  });

  it('limits guesses at recovery codes', async () => {
    const target = await new Browser().signIn();
    const replies = [];
    for (let i = 0; i < 6; i += 1) replies.push((await new Browser().post('/api/auth/recovery', { email: target.email, code: 'aaaa-bbbb-cccc-dddd' })).status);
    expect(replies.at(-1)).toBe(429);
    expect(lastCode(target.email)).toMatch(/^\d{8}$/);
  });
});
