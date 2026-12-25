import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';
import { newVisitor, VISITOR } from '../../src/shared/watch/inputs.ts';
import type { StepId } from '../../src/shared/watch/types.ts';
import type { AppEnv } from '../../src/worker/env.ts';
import { seal, unseal } from '../../src/worker/watch/run.ts';
import { answer, type Asked, FAKE, type Internet, pretendInternet, toResponse } from '../internet.ts';
import { Browser, must, rows } from './world.ts';

let internet: Internet;
let asked: Asked[];
beforeEach(() => {
  internet = pretendInternet();
  asked = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    return toResponse(answer(internet, { url: new URL(input), method, headers: new Headers(init.headers), body: String(init.body ?? '') }, asked), method);
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const start = (address = 'example.com') => {
  const browser = new Browser();
  const visitor = newVisitor();
  const step = (name: StepId, more: object = {}) => browser.post('/api/website-check', { address, step: name, visitor, ...more });
  return { browser, visitor, step, proof: () => browser.post('/api/website-check/proof', { address, visitor }) };
};

describe('the free website check', () => {
  it('shows anybody what any visitor could see', async () => {
    const { step, visitor } = start('https://www.Example.com/about');
    expect(visitor).toMatch(VISITOR);
    const { data } = await must(step('records'));
    expect(data).toMatchObject({ host: 'example.com', domain: 'example.com', borrowed: false, proof: null, sealed: null });
    expect(data.code).toMatch(/^fs-[0-9a-f]{20}$/);
    expect(data.result.problems.map((p: { rule: string }) => p.rule)).toContain('domain-expiry');
    expect((await must(step('front'))).data.result.problems.length).toBeGreaterThan(5);
  });
  it('says a name nobody has is probably a typing mistake, and still reports on one that’s gone missing', async () => {
    const typo = await start('exmaple.com').step('records');
    expect(typo).toMatchObject({ status: 422, data: { error: { code: 'nothing_there' } } });
    expect(typo.data.error.message).toContain('Check the spelling');
    const { data } = await must(start('shpo.example.edu').step('records'));
    expect(data.result.problems.map((p: { rule: string }) => p.rule)).toContain('no-address');
  });
  it('goes no further until the code is there, and stops when it’s taken away', async () => {
    const { step, proof } = start();
    const { code } = (await must(step('records'))).data;
    expect(await step('doors')).toMatchObject({ status: 403, data: { error: { code: 'not_proved' } } });
    expect((await must(proof())).data).toEqual({ proof: null, clue: 'nothing' });
    internet.names['TXT _founder-security.example.com'] = [`founder-security=${code}`];
    expect((await must(proof())).data.proof).toBe('dns');
    expect((await must(step('doors'))).data.result.problems.length).toBeGreaterThan(3);
    delete internet.names['TXT _founder-security.example.com'];
    expect((await step('doors')).status).toBe(403);
  });
  it('doesn’t let one person use another’s code', async () => {
    const owner = start();
    const { code } = (await must(owner.step('records'))).data;
    internet.names['TXT _founder-security.example.com'] = [`founder-security=${code}`];
    const other = start();
    expect((await other.step('doors')).status).toBe(403);
    expect((await must(other.proof())).data).toEqual({ proof: null, clue: 'other_code' });
  });
  it('hands what it learned from one step to the next without letting anybody change it', async () => {
    const { step } = start();
    const { code } = (await must(step('records'))).data;
    internet.names['TXT _founder-security.example.com'] = [`founder-security=${code}`];
    const { data } = await must(step('scripts'));
    expect(data.result.leads).toBeUndefined();
    for (const secret of [FAKE.stripe.slice(8, 40), FAKE.openai.slice(8, 40), FAKE.service]) expect(JSON.stringify(data)).not.toContain(secret);
    expect((await must(step('data', { sealed: data.sealed }))).data.result.problems.map((p: { rule: string }) => p.rule)).toContain('table-open');
    asked = [];
    const changed = data.sealed.replace('abcdefghijklmnopqrst', 'tsrqponmlkjihgfedcba');
    expect((await must(step('data', { sealed: changed }))).data.result.problems).toEqual([]);
    expect(asked.some((a) => a.url.includes('supabase'))).toBe(false);
  });
  it('only takes a note from one step to the next for half an hour', async () => {
    const leads = { supabase: null, firebase: null, whole: true };
    const note = await seal(env as AppEnv, 'example.com', leads);
    expect(await unseal(env as AppEnv, 'example.com', note)).toEqual(leads);
    expect(await unseal(env as AppEnv, 'example.org', note)).toBeNull();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000);
    try { expect(await unseal(env as AppEnv, 'example.com', note)).toBeNull(); } finally { clock.mockRestore(); }
  });
  it('leaves one database alone after a while, because a page can name anybody’s', async () => {
    const { step } = start('repairs.example.edu');
    internet.names['TXT _founder-security.example.edu'] = [`founder-security=${(await must(step('records'))).data.code}`];
    const sealed = await seal(env as AppEnv, 'repairs.example.edu', { supabase: { host: 'tsrqponmlkjihgfedcba.supabase.co', key: 'sb_publishable_abc', tables: ['profiles'] }, firebase: null, whole: true });
    const replies = await Promise.all(Array.from({ length: 22 }, () => step('data', { sealed })));
    expect(replies.filter((r) => r.status === 429)).toHaveLength(2);
    // Another website naming the same one shares the count. Without a database to ask, there's nothing to count.
    expect(asked.filter((a) => a.url.includes('tsrqponmlkjihgfedcba')).length).toBeGreaterThan(0);
    expect((await step('data')).status).toBe(200);
  });
  it('says why the code wasn’t found', async () => {
    const { step, proof } = start('example.org');
    const { code } = (await must(step('records'))).data;
    const page = internet.pages['www.example.org/'] as { status?: number; body: string };
    const [head, rest] = page.body.split('</head>') as [string, string];
    page.body = `${head}</head>${rest.replace('<a ', `<meta name="founder-security" content="${code}"><a `)}`;
    expect((await must(proof())).data.clue).toBe('too_low');
    page.body = `${head}<meta name="founder-security" content="fs-00000000000000000000"></head>${rest}`;
    expect((await must(proof())).data.clue).toBe('other_code');
    page.body = `${head}<meta name="founder-security" content="${code}"></head>${rest}`;
    expect((await must(proof())).data).toMatchObject({ proof: 'page' });
    page.status = 403;
    expect((await must(proof())).data.clue).toBe('turned_away');
    expect((await must(start('example.net').proof())).data.clue).toBe('moved');
    expect((await must(start('down.example.edu').proof())).data.clue).toBe('silent');
  });
  it('explains what’s wrong with an address, and never asks anybody for it', async () => {
    for (const [address, words] of [['someone@example.com', /email address/], ['192.168.0.1', /public internet/], ['co.uk', /whole of yours/], ['lovable.app', /whole of yours/], ['https://a:b@example.com', /never want them/]] as const) {
      const reply = await start(address).step('front');
      expect([address, reply.status]).toEqual([address, 422]);
      expect(reply.data.error.message).toMatch(words);
    }
    expect(asked).toEqual([]);
  });
  it('keeps nothing about the website', async () => {
    await must(start().step('front'));
    for (const { name } of await rows<{ name: string }>(`select name from sqlite_master where type = 'table' and name not like 'sqlite%' and name not like 'd1%' and name not like '_cf%'`)) {
      expect(JSON.stringify(await rows(`select * from ${name}`)), name).not.toContain('example.com');
    }
  });
  it('stops somebody who asks too often, and leaves one website alone after a while', async () => {
    const { browser } = start();
    const tries = await Promise.all(Array.from({ length: 151 }, () => browser.post('/api/website-check', { step: 'nonsense' })));
    expect(tries.filter((t) => t.status === 429)).toHaveLength(1);
    const crowd = await Promise.all(Array.from({ length: 122 }, () => start('tidy-tiger.lovable.app').step('records')));
    expect(crowd.filter((t) => t.status === 429)).toHaveLength(2);
    // Making up names under one domain doesn't get round it.
    const names = await Promise.all(Array.from({ length: 122 }, (_, i) => start(`shop${i}.example.net`).step('records')));
    expect(names.filter((t) => t.status === 429)).toHaveLength(2);
  });
});
