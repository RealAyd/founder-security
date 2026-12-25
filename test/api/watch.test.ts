import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workspace } from '../../src/shared/model.ts';
import { STEP_IDS, type StepId, type StepRecord } from '../../src/shared/watch/types.ts';
import { dueNext, doRounds, nextStep } from '../../src/worker/watch/rounds.ts';
import { answer, type Asked, type Internet, pretendInternet, toResponse } from '../internet.ts';
import { db, emailsTo, type Founder, founder, inbox, join, must, rows, settle } from './world.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
let internet: Internet;
let asked: Asked[];
/** Later than anything the other tests made, so nothing else is waiting. */
let now: number;
beforeEach(async () => {
  internet = pretendInternet();
  asked = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    return toResponse(answer(internet, { url: new URL(input), method, headers: new Headers(init.headers), body: String(init.body ?? '') }, asked), method);
  });
  await db.exec('delete from websites');
  now = Date.now() + 40 * MINUTE;
  inbox.length = 0;
});
afterEach(() => { vi.unstubAllGlobals(); });

/** One run of the timetable, a minute after the last. */
const minute = () => doRounds(env, (now += MINUTE));
/** Runs until nothing is waiting. */
const untilQuiet = async (most = 30) => { let looks = 0; while (looks < most && await minute()) looks += 1; return looks; };
const add = async (who: Founder, address = 'example.com', prove = false) => {
  const { data } = await must(who.browser.post(`${who.at}/websites`, { address }));
  const site = (data.workspace as Workspace).websites.find((w) => w.id === data.id)!;
  if (prove) {
    internet.names[`TXT _founder-security.${site.domain}`] = [`founder-security=${site.code}`];
    await must(who.browser.post(`${who.at}/websites/${data.id}/proof`, {}));
  }
  return data.id as string;
};
const steps = async (id: string) => JSON.parse((await rows<{ steps: string }>('select steps from websites where id = ?', id))[0]!.steps) as Partial<Record<StepId, StepRecord>>;
const notes = (who: Founder) => rows<{ title: string; body: string; link: string }>('select title, body, link from notifications where business_id = ? order by rowid', who.bid);
const problem = async (id: string, rule: string) => (await rows<{ id: string; fixed_at: string | null }>('select id, fixed_at from site_problems where website_id = ? and rule = ?', id, rule))[0];

describe('the daily watch', () => {
  it('finishes a first look somebody closed early, one step a minute, then rests for a day', async () => {
    const who = await founder();
    const id = await add(who, 'example.com', true);
    expect(Object.keys(await steps(id))).toEqual(['records']);
    expect(await untilQuiet()).toBe(6);
    expect(Object.keys(await steps(id)).sort()).toEqual([...STEP_IDS].sort());
    expect((await rows('select id from site_problems where website_id = ?', id)).length).toBe(35);
    const ws = await who.workspace();
    expect(ws.tasks.some((t) => t.ruleKey?.startsWith('problem:'))).toBe(true);
    const first = asked.length;
    now += 20 * 60 * MINUTE;
    expect(await minute()).toBe(0);
    expect(asked.length).toBe(first);
    now += 5 * 60 * MINUTE;
    expect(await untilQuiet()).toBeGreaterThanOrEqual(7);
  });

  it('only looks at the front of a website nobody has proved is theirs', async () => {
    const who = await founder();
    const id = await add(who);
    expect(await untilQuiet()).toBe(1);
    expect(Object.keys(await steps(id)).sort()).toEqual(['front', 'records']);
    expect(asked.some((a) => a.url.includes('.env') || a.url.includes('supabase'))).toBe(false);
  });

  it('says nothing when nothing has changed', async () => {
    const who = await founder();
    await add(who, 'example.org', true);
    await untilQuiet();
    await db.exec('delete from notifications');
    const lines = (await rows('select id from audit_log where business_id = ?', who.bid)).length;
    inbox.length = 0;
    now += DAY;
    expect(await untilQuiet()).toBeGreaterThanOrEqual(7);
    expect(await notes(who)).toEqual([]);
    expect(inbox).toEqual([]);
    expect((await rows('select id from audit_log where business_id = ?', who.bid)).length).toBe(lines);
  });

  it('tells the people in charge what’s new, and emails only that there’s something to see', async () => {
    const who = await founder({ name: 'Marigold Ltd' });
    const [admin, quiet, viewer] = [await join(who, 'admin'), await join(who, 'admin'), await join(who, 'viewer')];
    // Emails are off until somebody asks for them.
    await must(admin.patch(`${who.at}/preferences`, { emailReminders: true }));
    const id = await add(who, 'example.org', true);
    await untilQuiet();
    await db.exec('delete from notifications');
    inbox.length = 0;
    now += DAY;

    internet.pages['example.org/.env'] = internet.pages['www.example.org/.env'] = { type: 'text/plain', body: 'DATABASE_URL=postgres://owner:hunter22@db.example.org/live\nNOTHING=here' };
    await untilQuiet();
    await settle();
    const told = await notes(who);
    expect(told).toHaveLength(3);
    expect(told[0]).toMatchObject({ link: `/app/websites/${id}#${(await problem(id, 'open-file'))!.id}`, body: 'Our daily look saw this on example.org.' });
    expect(JSON.stringify(told)).not.toContain('hunter22');
    for (const b of [who.browser, admin]) {
      const mail = emailsTo(b.email);
      expect(mail).toHaveLength(1);
      expect(`${mail[0]!.subject} ${mail[0]!.text}`).not.toMatch(/marigold|example\.org|password|file|\.env/i);
      expect(mail[0]!.text).toContain('/app/websites');
      expect(mail[0]!.text).not.toContain(id);
    }
    for (const b of [quiet, viewer]) expect(emailsTo(b.email)).toEqual([]);
    expect(await rows(`select actor, actor_id, subject from audit_log where business_id = ? and action = 'website.worse' order by rowid desc limit 1`, who.bid)).toEqual([{ actor: 'The daily watch', actor_id: null, subject: 'example.org' }]);
    expect((await who.workspace()).tasks.some((t) => t.link?.startsWith(`/app/websites/${id}#`) && t.status === 'open')).toBe(true);

    // And the good news, which can wait until they next sign in.
    await db.exec('delete from notifications');
    inbox.length = 0;
    delete internet.pages['example.org/.env'];
    delete internet.pages['www.example.org/.env'];
    now += DAY;
    await untilQuiet();
    await settle();
    expect((await notes(who))[0]).toMatchObject({ title: 'Something’s been put right on example.org' });
    expect(inbox).toEqual([]);
    expect((await problem(id, 'open-file'))!.fixed_at).not.toBeNull();
    expect((await who.workspace()).tasks.filter((t) => t.link?.startsWith(`/app/websites/${id}#`)).every((t) => t.status === 'done')).toBe(true);
  });

  it('looks twice before saying a website is down', async () => {
    const who = await founder();
    const id = await add(who, 'example.org', true);
    await untilQuiet();
    await db.exec('delete from notifications');
    const pages = internet.pages;
    const down = Object.fromEntries(Object.entries(pages).filter(([key]) => !/^(http:\/\/)?(www\.)?example\.org\//.test(key)));

    // A blip: gone once, back ten minutes later. Nobody hears about it.
    now += DAY;
    internet.pages = down;
    while (!(await steps(id)).front!.unsure) expect(await minute()).toBe(1);
    expect(await problem(id, 'site-down')).toBeUndefined();
    expect(await minute()).toBe(0);
    internet.pages = pages;
    now += 10 * MINUTE;
    await untilQuiet();
    expect((await steps(id)).front).not.toHaveProperty('unsure');
    expect(await notes(who)).toEqual([]);

    // The real thing.
    now += DAY;
    internet.pages = down;
    while (!(await steps(id)).front!.unsure) expect(await minute()).toBe(1);
    now += 10 * MINUTE;
    await untilQuiet();
    now += 11 * MINUTE;
    await untilQuiet();
    expect((await problem(id, 'site-down'))!.fixed_at).toBeNull();
    expect((await notes(who)).some((n) => n.title === 'Your website isn’t opening')).toBe(true);
  });

  it('stops looking behind the front page when the code has gone, and says so once', async () => {
    const who = await founder();
    const id = await add(who, 'example.org', true);
    await untilQuiet();
    await db.exec('delete from notifications');
    inbox.length = 0;
    delete internet.names['TXT _founder-security.example.org'];
    now += DAY;
    await untilQuiet();
    expect((await rows('select proof from websites where id = ?', id))[0]).toEqual({ proof: 'dns' });
    expect(await notes(who)).toEqual([]);
    now += 11 * MINUTE;
    await untilQuiet();
    await settle();
    expect((await rows('select proof from websites where id = ?', id))[0]).toEqual({ proof: null });
    expect((await notes(who)).map((n) => n.title)).toEqual(['We can’t look at example.org properly any more']);
    expect(emailsTo(who.browser.email)).toHaveLength(1);
    now += 2 * DAY;
    await untilQuiet();
    expect(await notes(who)).toHaveLength(1);
  });

  it('leaves alone what’s switched off, and starts at once when it’s switched on', async () => {
    const who = await founder();
    const id = await add(who);
    await must(who.browser.patch(`${who.at}/websites/${id}`, { watch: false }));
    now += 3 * DAY;
    expect(await minute()).toBe(0);
    await must(who.browser.patch(`${who.at}/websites/${id}`, { watch: true }));
    expect(await minute()).toBe(1);
  });

  it('never has two runs on the same website', async () => {
    const who = await founder();
    await add(who, 'example.com');
    now += MINUTE;
    expect((await Promise.all([doRounds(env, now), doRounds(env, now), doRounds(env, now)])).sort()).toEqual([0, 0, 1]);
  });

  it('takes the one that’s waited longest first, and can take more at a time', async () => {
    const who = await founder();
    const ids: string[] = [];
    for (const address of ['example.com', 'example.org', 'app.example.com']) ids.push(await add(who, address));
    await db.batch(ids.map((id, i) => db.prepare('update websites set due_at = ? where id = ?').bind(new Date(now - (i === 1 ? 9 : i) * MINUTE).toISOString(), id)));
    await minute();
    expect(Object.keys(await steps(ids[1]!))).toContain('front');
    expect(Object.keys(await steps(ids[0]!))).not.toContain('front');
    expect(await doRounds(env, (now += MINUTE), 10)).toBe(2);
    for (const id of ids) expect(Object.keys(await steps(id))).toContain('front');
  });

  it('sees to people who’ve paid before anybody else, however long the others have waited', async () => {
    const [free, paid] = [await founder({ plan: 'free' }), await founder()];
    const waiting = await add(free, 'example.com');
    const [first, second] = [await add(paid, 'example.org'), await add(paid, 'app.example.com')];
    const due = (id: string, minutes: number) => db.prepare('update websites set due_at = ? where id = ?').bind(new Date(now - minutes * MINUTE).toISOString(), id);
    await db.batch([due(waiting, 500), due(first, 1), due(second, 2)]);
    const looked = async () => (await Promise.all([waiting, first, second].map(async (id) => 'front' in await steps(id)))).join();
    await minute();
    expect(await looked()).toBe('false,false,true');
    await minute();
    expect(await looked()).toBe('false,true,true');
    await minute();
    expect(await looked()).toBe('true,true,true');
  });

  it('moves on when something breaks halfway, instead of breaking in the same place each minute', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const who = await founder();
    const id = await add(who, 'example.org', true);
    await db.exec(`create trigger break_problems before update of found on websites begin select raise(abort, 'broken for the test'); end`);
    try {
      expect(await minute()).toBe(1);
      const after = await steps(id);
      expect(Object.values(after).filter((s) => s.notes[0]?.startsWith('We started looking'))).toHaveLength(1);
      expect(JSON.stringify(quiet.mock.calls)).toContain('watch_failed');
      expect(JSON.stringify(quiet.mock.calls)).not.toContain('example.org');
    } finally {
      await db.exec('drop trigger break_problems');
      quiet.mockRestore();
    }
    now += 6 * MINUTE;
    expect(await untilQuiet()).toBeGreaterThanOrEqual(4);
  });
});

describe('what it looks at next', () => {
  const at = (hoursAgo: number, more: Partial<StepRecord> = {}): StepRecord => ({ at: new Date(Date.UTC(2026, 11, 25, 12) - hoursAgo * 60 * MINUTE).toISOString(), outcome: 'done', notes: [], ...more });
  const noon = Date.UTC(2026, 11, 25, 12);
  const all = (hoursAgo: number, more: Partial<Record<StepId, StepRecord>> = {}) => ({ ...Object.fromEntries(STEP_IDS.map((s) => [s, at(hoursAgo)])), ...more }) as Partial<Record<StepId, StepRecord>>;
  it('is whatever has gone longest without a look', () => {
    expect(nextStep({ proof: 'dns', leads: null, steps: all(25, { links: at(40) }) }, noon)).toBe('links');
    expect(nextStep({ proof: 'dns', leads: null, steps: all(23) }, noon)).toBeNull();
    expect(nextStep({ proof: null, leads: null, steps: all(25, { links: at(400), records: at(1) }) }, noon)).toBe('front');
    expect(dueNext({ proof: 'dns', steps: all(1, { links: at(20) }) }, noon)).toBe(new Date(noon + 4 * 60 * MINUTE).toISOString());
  });
  it('is the thing it wasn’t sure of, if there is one', () => {
    const steps = all(1, { front: at(1, { unsure: true }) });
    expect(nextStep({ proof: 'dns', leads: null, steps }, noon)).toBe('front');
    expect(dueNext({ proof: 'dns', steps }, noon)).toBe(new Date(noon + 10 * MINUTE).toISOString());
  });
  it('is the code before the database, because the code says where the database is', () => {
    const steps = all(1, { data: at(30), scripts: at(5) });
    expect(nextStep({ proof: 'dns', leads: null, steps }, noon)).toBe('scripts');
    expect(nextStep({ proof: 'dns', leads: null, steps: { ...steps, scripts: at(0.5) } }, noon)).toBe('data');
    expect(nextStep({ proof: 'dns', leads: { supabase: null, firebase: null, whole: true } as never, steps }, noon)).toBe('data');
  });
});
