import { describe, expect, it } from 'vitest';
import { SoftKey } from './authenticator.ts';
import { Browser, db, emailsTo, founder, join, lastCode, must, rows, settle, unique } from './world.ts';

describe('signing in with an emailed code', () => {
  it('works once, and only in the browser that asked', async () => {
    const email = unique();
    const mine = new Browser();
    await must(mine.post('/api/auth/code', { email }));
    const code = lastCode(email);
    expect(code).toMatch(/^\d{8}$/);

    // Someone who saw the code but did not ask for it cannot use it.
    const theirs = new Browser();
    expect((await theirs.post('/api/auth/code/verify', { code })).status).toBe(400);
    await theirs.post('/api/auth/code', { email: unique() });
    expect((await theirs.post('/api/auth/code/verify', { code })).data.error.code).toBe('wrong_code');

    const ok = await mine.post('/api/auth/code/verify', { code });
    expect(ok.data).toEqual({ ok: true, isNew: true });
    expect((await mine.get('/api/me')).data.user.email).toBe(email);

    const again = new Browser();
    again.cookies.set('flow', mine.cookies.get('flow') ?? 'gone');
    expect((await again.post('/api/auth/code/verify', { code })).status).toBe(400);
  });

  it('stops after five wrong tries, even if the sixth is right', async () => {
    const email = unique();
    const b = new Browser();
    await must(b.post('/api/auth/code', { email }));
    const code = lastCode(email);
    const wrong = code === '00000000' ? '11111111' : '00000000';
    for (let i = 0; i < 5; i += 1) expect((await b.post('/api/auth/code/verify', { code: wrong })).status).toBe(400);
    expect((await b.post('/api/auth/code/verify', { code })).data.error.code).toBe('wrong_code');
  });

  it('counts tries that arrive together', async () => {
    const email = unique();
    const b = new Browser();
    await must(b.post('/api/auth/code', { email }));
    await Promise.all(Array.from({ length: 12 }, (_, i) => b.post('/api/auth/code/verify', { code: String(10000000 + i) })));
    const [row] = await rows<{ attempts: number }>('select attempts from login_codes where email = ?', email);
    expect(row!.attempts).toBe(5);
    expect((await b.post('/api/auth/code/verify', { code: lastCode(email) })).status).toBe(400);
  });

  it('refuses an expired code and never stores the code itself', async () => {
    const email = unique();
    const b = new Browser();
    await must(b.post('/api/auth/code', { email }));
    const [row] = await rows('select * from login_codes where email = ?', email);
    expect(JSON.stringify(row)).not.toContain(lastCode(email));
    await db.prepare(`update login_codes set expires_at = '2020-01-01T00:00:00.000Z' where email = ?`).bind(email).run();
    expect((await b.post('/api/auth/code/verify', { code: lastCode(email) })).status).toBe(400);
  });

  it('limits how many codes one person can ask for, without letting a stranger keep the owner of the address out', async () => {
    const email = unique();
    const stranger = new Browser();
    const replies = [];
    for (let i = 0; i < 6; i += 1) replies.push((await stranger.post('/api/auth/code', { email })).status);
    expect(replies).toEqual([200, 200, 200, 200, 200, 429]);
    expect(emailsTo(email)).toHaveLength(5);
    await new Browser().signIn(email);
    expect(JSON.stringify(await rows('select * from rate_limits'))).not.toContain(email);
  });

  it('never fills somebody’s inbox, however many places ask', async () => {
    const email = unique();
    const replies = [];
    for (let i = 0; i < 31; i += 1) replies.push((await new Browser().post('/api/auth/code', { email })).status);
    expect(replies.filter((s) => s === 200)).toHaveLength(30);
    expect(replies.at(-1)).toBe(429);
  });

  it('counts the codes that prove a new address too, or a few accounts could fill somebody’s inbox', async () => {
    const email = unique();
    const replies = [];
    for (let i = 0; i < 7; i += 1) {
      const b = await new Browser().signIn();
      for (let j = 0; j < 5; j += 1) replies.push((await b.post('/api/me/security/email', { email })).status);
    }
    expect(replies.filter((s) => s === 200)).toHaveLength(30);
    expect(replies.at(-1)).toBe(429);
  });

  it('counts a home or an office as one place, whichever of its addresses is used', async () => {
    const from = async (ip: string) => (await new Browser().send('POST', '/api/auth/code', { email: unique() }, { 'cf-connecting-ip': ip })).status;
    const replies = [];
    for (let i = 0; i < 21; i += 1) replies.push(await from(`2001:db8:12:34:${(i + 1).toString(16)}::${i}`));
    expect(replies.filter((s) => s === 200)).toHaveLength(20);
    expect(replies.at(-1)).toBe(429);
    expect(await from('2001:db8:12:35::1')).toBe(200);
  });

  it('gives the same answer whether or not the address has an account', async () => {
    const known = await new Browser().signIn();
    const a = await new Browser().post('/api/auth/code', { email: known.email });
    const b = await new Browser().post('/api/auth/code', { email: unique() });
    expect(a.data).toEqual(b.data);
    expect(a.status).toBe(b.status);
  });

  it('refuses addresses that are not addresses', async () => {
    for (const email of ['', 'nope', 'a@b', 'a@example.test, b@example.test', `a@example.test\nBcc: b@example.test`]) {
      expect((await new Browser().post('/api/auth/code', { email })).status, email).toBe(422);
    }
  });
});

describe('sessions', () => {
  it('uses a cookie scripts cannot read, stores only a fingerprint, and ends on the server', async () => {
    const b = new Browser();
    const email = unique();
    await must(b.post('/api/auth/code', { email }));
    const res = await b.post('/api/auth/code/verify', { code: lastCode(email) });
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('session='))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const token = b.cookies.get('session')!;
    expect(JSON.stringify(await rows('select * from sessions'))).not.toContain(token);

    const copy = new Browser();
    copy.cookies.set('session', token);
    expect((await copy.get('/api/me')).status).toBe(200);
    await must(b.post('/api/auth/sign-out'));
    expect((await copy.get('/api/me')).status).toBe(401);
  });

  it('ends after a week unused and after 30 days whatever happens', async () => {
    const idle = await new Browser().signIn();
    await db.prepare(`update sessions set last_seen_at = ? where user_id = (select id from users where email = ?)`).bind(new Date(Date.now() - 7.1 * 86_400_000).toISOString(), idle.email).run();
    expect((await idle.get('/api/me')).status).toBe(401);
    const old = await new Browser().signIn();
    await db.prepare(`update sessions set expires_at = ? where user_id = (select id from users where email = ?)`).bind(new Date(Date.now() - 1000).toISOString(), old.email).run();
    expect((await old.get('/api/me')).status).toBe(401);
  });

  it('replaces the old session when the same browser signs in again', async () => {
    const b = await new Browser().signIn();
    const before = new Map(b.cookies);
    await b.signIn(b.email);
    expect((await must(b.get('/api/me/security'))).data.sessions).toHaveLength(1);
    // The old cookie is worth nothing now, even to somebody who copied it earlier.
    b.cookies.clear();
    for (const [k, v] of before) b.cookies.set(k, v);
    expect((await b.get('/api/me')).status).toBe(401);
  });

  it('lets you end another session, but not somebody else’s', async () => {
    const email = unique();
    const phone = await new Browser().signIn(email);
    const laptop = await new Browser().signIn(email);
    const stranger = await new Browser().signIn();
    const { data } = await must(laptop.get('/api/me/security'));
    const other = data.sessions.find((s: { current: boolean }) => !s.current).id;
    await stranger.del(`/api/me/security/sessions/${other}`);
    expect((await phone.get('/api/me')).status).toBe(200);
    await must(laptop.post('/api/me/security/sessions/end-others'));
    expect((await phone.get('/api/me')).status).toBe(401);
    expect((await laptop.get('/api/me')).status).toBe(200);
  });

  it('refuses writes from other websites', async () => {
    const { browser, at } = await founder();
    const body = { name: 'A' };
    const foreign: Record<string, string>[] = [{ origin: 'https://evil.example' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: '' }];
    for (const headers of foreign) {
      const res = await browser.send('PATCH', at, body, headers);
      expect(res.data.error.code, JSON.stringify(headers)).toBe('wrong_origin');
    }
    expect((await browser.send('POST', `${at}/people`, 'name=A', { 'content-type': 'application/x-www-form-urlencoded' })).status).toBe(415);
  });
});

describe('passkeys', () => {
  it('can be added and then used to sign in', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    await must(b.post('/api/auth/sign-out'));
    await b.signInWithPasskey();
    const { data } = await b.get('/api/me');
    expect(data.user).toMatchObject({ email: b.email, passkeys: 1 });
    await settle();
    expect(emailsTo(b.email).some((m) => m.subject.includes('passkey was added'))).toBe(true);
  });

  it('refuses the wrong website, a missing fingerprint or PIN, a changed challenge and a borrowed identity', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    const other = await new Browser().signIn();
    const [stranger] = await rows<{ id: string }>('select id from users where email = ?', other.email);
    const handle = btoa(stranger!.id).replace(/=+$/, '');
    for (const wrong of [{ origin: 'https://founder-security.evil.example' }, { rpId: 'evil.example' }, { verified: false }, { challenge: 'AAAA' }, { handle }]) {
      const guest = new Browser();
      const { data } = await must(guest.post('/api/auth/passkey/options'));
      const res = await guest.post('/api/auth/passkey/verify', { response: await b.key!.sign(data, wrong) });
      expect(res.data.error.code, JSON.stringify(wrong)).toBe('passkey_failed');
      expect((await guest.get('/api/me')).status).toBe(401);
    }
  });

  it('refuses the same answer twice', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    const guest = new Browser();
    const { data } = await must(guest.post('/api/auth/passkey/options'));
    const response = await b.key!.sign(data);
    const flow = guest.cookies.get('flow')!;
    await must(guest.post('/api/auth/passkey/verify', { response }));
    const replay = new Browser();
    replay.cookies.set('flow', flow);
    expect((await replay.post('/api/auth/passkey/verify', { response })).data.error.code).toBe('start_again');
  });

  it('refuses a passkey that was never saved, and somebody else’s when confirming', async () => {
    const stranger = await SoftKey.make();
    const guest = new Browser();
    const { data } = await must(guest.post('/api/auth/passkey/options'));
    expect((await guest.post('/api/auth/passkey/verify', { response: await stranger.sign(data) })).status).toBe(400);

    const a = await new Browser().signIn();
    await a.addPasskey();
    const b = await new Browser().signIn();
    await b.addPasskey();
    await b.becomeStale();
    const options = await must(b.post('/api/me/security/confirm/passkey/options'));
    expect((await b.post('/api/me/security/confirm/passkey/verify', { response: await a.key!.sign(options.data) })).status).toBe(400);
    expect((await b.post('/api/me/security/passkeys/options')).data.error.code).toBe('confirm_identity');
  });
});

describe('passkeys only', () => {
  it('stops emailed codes, and recovery codes work once each', async () => {
    const b = await new Browser().signIn();
    expect((await b.post('/api/me/security/passkey-only', { on: true })).data.error.code).toBe('no_passkey');
    await b.addPasskey();
    const { data } = await must(b.post('/api/me/security/passkey-only', { on: true }));
    expect(data.codes).toHaveLength(10);
    expect(JSON.stringify(await rows('select * from recovery_codes'))).not.toContain(data.codes[0].replaceAll('-', ''));

    const guest = new Browser();
    const before = emailsTo(b.email).length;
    expect((await guest.post('/api/auth/code', { email: b.email })).data).toEqual({ ok: true });
    const mail = emailsTo(b.email).slice(before);
    expect(mail).toHaveLength(1);
    expect(mail[0]!.text).not.toMatch(/Your code/);
    expect((await guest.post('/api/auth/code/verify', { code: '12345678' })).status).toBe(400);

    await must(guest.post('/api/auth/recovery', { email: b.email, code: data.codes[0].toUpperCase() }));
    expect((await guest.get('/api/me')).data.user.email).toBe(b.email);
    expect((await new Browser().post('/api/auth/recovery', { email: b.email, code: data.codes[0] })).status).toBe(400);
    const other = await new Browser().signIn();
    expect((await new Browser().post('/api/auth/recovery', { email: other.email, code: data.codes[1] })).status).toBe(400);
    // A failed try by a stranger must not have used up the real owner's code.
    await must(new Browser().post('/api/auth/recovery', { email: b.email, code: data.codes[1] }));
    await settle();
    expect(emailsTo(b.email).some((m) => m.subject === 'A recovery code was used')).toBe(true);
  });

  it('refuses a code that was sent just before it was switched on', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    const waiting = new Browser();
    await must(waiting.post('/api/auth/code', { email: b.email }));
    const code = lastCode(b.email);
    await must(b.post('/api/me/security/passkey-only', { on: true }));
    expect((await waiting.post('/api/auth/code/verify', { code })).data.error.code).toBe('passkey_only');
    expect((await waiting.get('/api/me')).status).toBe(401);
  });

  it('signs out everywhere else, because somebody could already be in with an emailed code', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    const intruder = await new Browser().signIn(b.email);
    await must(b.post('/api/me/security/passkey-only', { on: true }));
    expect((await intruder.get('/api/me')).status).toBe(401);
    expect((await b.get('/api/me')).status).toBe(200);
  });

  it('leaves no recovery codes behind when emailed codes are allowed again', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    const { data } = await must(b.post('/api/me/security/passkey-only', { on: true }));
    await must(b.post('/api/me/security/passkey-only', { on: false }));
    expect((await new Browser().post('/api/auth/recovery', { email: b.email, code: data.codes[0] })).status).toBe(400);
  });

  it('sends an email whenever new recovery codes are made', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    const { data: first } = await must(b.post('/api/me/security/passkey-only', { on: true }));
    const { data: next } = await must(b.post('/api/me/security/recovery-codes'));
    await settle();
    expect(emailsTo(b.email).at(-1)!.subject).toBe('New recovery codes were made for your account');
    expect((await new Browser().post('/api/auth/recovery', { email: b.email, code: first.codes[0] })).status).toBe(400);
    await must(new Browser().post('/api/auth/recovery', { email: b.email, code: next.codes[0] }));
  });

  it('will not let you remove your only passkey', async () => {
    const b = await new Browser().signIn();
    await b.addPasskey();
    await must(b.post('/api/me/security/passkey-only', { on: true }));
    const { data } = await b.get('/api/me/security');
    expect((await b.del(`/api/me/security/passkeys/${data.passkeys[0].id}`)).data.error.code).toBe('last_passkey');
    await must(b.post('/api/me/security/passkey-only', { on: false }));
    await must(b.del(`/api/me/security/passkeys/${data.passkeys[0].id}`));
  });
});

describe('proving it is still you', () => {
  it('is needed before anything that could hand over the account', async () => {
    const { browser, at } = await founder({ name: 'Stale Ltd' });
    await browser.becomeStale();
    const asks: [string, string, unknown][] = [
      ['POST', '/api/me/security/passkeys/options', {}], ['POST', '/api/me/security/passkey-only', { on: true }], ['POST', '/api/me/security/recovery-codes', {}],
      ['POST', '/api/me/security/email', { email: unique() }], ['DELETE', '/api/me', { email: browser.email }], ['DELETE', at, { name: 'Stale Ltd' }],
      ['GET', `${at}/export`, undefined], ['POST', `${at}/support-access`, { days: 1 }], ['POST', `${at}/invites`, { email: unique(), role: 'admin' }],
    ];
    for (const [method, path, body] of asks) expect((await browser.send(method, path, body)).data.error?.code, `${method} ${path}`).toBe('confirm_identity');

    await must(browser.post('/api/me/security/confirm/code'));
    await must(browser.post('/api/me/security/confirm/code/verify', { code: lastCode(browser.email) }));
    expect((await browser.get(`${at}/export`)).status).toBe(200);
  });

  it('does not accept a code that was sent for something else', async () => {
    const b = await new Browser().signIn();
    await must(b.post('/api/auth/code', { email: b.email }));
    expect((await b.post('/api/me/security/confirm/code/verify', { code: lastCode(b.email) })).status).toBe(400);
    await must(b.post('/api/me/security/confirm/code'));
    expect((await b.post('/api/auth/code/verify', { code: lastCode(b.email) })).status).toBe(400);
  });

  it('changes the email address only after the new address is proved, and tells the old one', async () => {
    const b = await new Browser().signIn();
    const next = unique('new');
    await must(b.post('/api/me/security/email', { email: next }));
    await must(b.post('/api/me/security/email/verify', { code: lastCode(next) }));
    expect((await b.get('/api/me')).data.user.email).toBe(next);
    await settle();
    expect(emailsTo(b.email).at(-1)!.subject).toBe('Your sign-in email address was changed');

    const taken = await new Browser().signIn();
    await must(b.post('/api/me/security/email', { email: taken.email }));
    expect((await b.post('/api/me/security/email/verify', { code: lastCode(taken.email) })).data.error.code).toBe('email_taken');
  });
});

describe('changes to how somebody signs in', () => {
  it('are written down in every business they can reach', async () => {
    const who = await founder();
    const viewer = await join(who, 'viewer');
    const before = viewer.email;
    await viewer.addPasskey();
    const { data } = await must(viewer.post('/api/me/security/passkey-only', { on: true }));
    await must(viewer.post('/api/me/security/recovery-codes'));
    await must(viewer.post('/api/me/security/passkey-only', { on: false }));
    await must(viewer.del(`/api/me/security/passkeys/${(await must(viewer.get('/api/me/security'))).data.passkeys[0].id}`));
    const next = unique('new');
    await must(viewer.post('/api/me/security/email', { email: next }));
    await must(viewer.post('/api/me/security/email/verify', { code: lastCode(next) }));
    const entries = (await must(who.browser.get(`${who.at}/record`))).data.entries.filter((e: { action: string }) => e.action.startsWith('me.')).toReversed();
    expect(entries.map((e: { action: string }) => e.action)).toEqual(['me.passkey_add', 'me.passkey_only', 'me.recovery_new', 'me.codes_on', 'me.passkey_remove', 'me.email']);
    expect(entries.at(-1)).toMatchObject({ subject: before, email: next, staff: false });
    expect(JSON.stringify(entries)).not.toContain(data.codes[0]);
  });

  it('include signing in with a recovery code', async () => {
    const { browser: b, at } = await founder();
    await b.addPasskey();
    const { data } = await must(b.post('/api/me/security/passkey-only', { on: true }));
    const elsewhere = new Browser();
    await must(elsewhere.post('/api/auth/recovery', { email: b.email, code: data.codes[0] }));
    expect((await must(elsewhere.get(`${at}/record`))).data.entries[0]).toMatchObject({ action: 'me.recovery_used', actor: 'Ngozi' });
  });

  it('refuse a passkey name that looks like a key', async () => {
    const b = await new Browser().signIn();
    const key = await SoftKey.make();
    const { data } = await must(b.post('/api/me/security/passkeys/options'));
    // Put together from pieces so that nothing in this file looks like a real key to a scanner.
    const res = await b.post('/api/me/security/passkeys', { response: await key.register(data), name: ['sk', 'live', '51HxYzAbCdEfGhIjKlMnOpQrStUvWx'].join('_') });
    expect(res.data.error.code).toBe('secret');
    expect(await rows('select id from passkeys where user_id = (select id from users where email = ?)', b.email)).toEqual([]);
  });
});

describe('closing an account', () => {
  it('is refused while you are the only owner of a business, then removes everything', async () => {
    const { browser, at } = await founder({ name: 'Gone Ltd' });
    expect((await browser.del('/api/me', { email: 'wrong@example.test' })).status).toBe(422);
    expect((await browser.del('/api/me', { email: browser.email })).data.error.code).toBe('only_owner');
    expect((await browser.del(at, { name: 'gone' })).status).toBe(422);
    await must(browser.del(at, { name: 'Gone Ltd' }));
    await must(browser.del('/api/me', { email: browser.email }));
    expect((await browser.get('/api/me')).status).toBe(401);
    expect(await rows('select id from users where email = ?', browser.email)).toHaveLength(0);
  });
});
