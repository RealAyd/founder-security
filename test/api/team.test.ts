import { describe, expect, it } from 'vitest';
import { Browser, emailsTo, type Founder, founder, join, lastCode, must, rows, settle, unique } from './world.ts';

const idOf = async (b: Browser) => (await must(b.get('/api/me'))).data.user.id as string;
const tokenTo = (email: string) => /\/app\/invite#(\S+)/.exec(emailsTo(email).at(-1)!.text)![1]!;
const owners = (who: Founder) => rows(`select user_id from memberships where business_id = ? and role = 'owner'`, who.bid);
/** A business with two owners who trust each other, for now. */
async function twoOwners() {
  const who = await founder();
  const other = await join(who, 'admin');
  const [me, them] = [await idOf(who.browser), await idOf(other)];
  await must(who.browser.patch(`${who.at}/members/${them}`, { role: 'owner' }));
  return { ...who, other, me, them };
}

describe('invitations', () => {
  it('only work for the address they were sent to, once', async () => {
    const owner = await founder();
    const email = unique('invited');
    await must(owner.browser.post(`${owner.at}/invites`, { email, role: 'viewer' }));
    const token = tokenTo(email);
    expect(JSON.stringify(await rows('select * from invites'))).not.toContain(token);
    const look = await must(new Browser().post('/api/invitations/look', { token }));
    expect(look.data).toMatchObject({ business: 'Larkrise', role: 'viewer' });
    expect(look.data.sentTo).not.toBe(email);
    const stranger = await new Browser().signIn();
    expect((await stranger.post('/api/invitations/accept', { token })).data.error.code).toBe('other_email');
    const guest = await new Browser().signIn(email);
    const tries = await Promise.all([1, 2, 3].map(() => guest.post('/api/invitations/accept', { token })));
    expect(tries.map((r) => r.status).toSorted()).toEqual([200, 404, 404]);
    expect((await guest.post('/api/invitations/accept', { token })).status).toBe(404);
  });

  it('stop working when whoever sent them couldn’t send them any more', async () => {
    const owner = await founder();
    const { browser: b, at } = owner;
    const ways: Record<string, (admin: Browser, id: string) => Promise<unknown>> = {
      'they were removed': (_, id) => must(b.del(`${at}/members/${id}`)),
      'they were given a smaller role': (_, id) => must(b.patch(`${at}/members/${id}`, { role: 'viewer' })),
      'they left': (admin, id) => must(admin.del(`${at}/members/${id}`)),
      'they closed their account': (admin) => must(admin.del('/api/me', { email: admin.email })),
    };
    for (const [how, lose] of Object.entries(ways)) {
      const admin = await join(owner, 'admin');
      const email = unique('second-address');
      const invite = (await must(admin.post(`${at}/invites`, { email, role: 'viewer' }))).data.id;
      const task = (await must(b.post(`${at}/tasks`, { title: 'Write the notes', area: 'continuity', assigneeId: invite }))).data.id;
      const token = tokenTo(email);
      await lose(admin, await idOf(admin));
      const guest = await new Browser().signIn(email);
      expect((await guest.post('/api/invitations/accept', { token })).status, how).toBe(404);
      expect((await guest.get(`${at}/workspace`)).status, how).toBe(404);
      const ws = await owner.workspace();
      expect(ws.invites, how).toEqual([]);
      expect(ws.tasks.find((t) => t.id === task)!.assigneeId, how).toBeNull();
    }
  });

  it('to be an administrator come only from an owner, and the owners hear when one is taken up', async () => {
    const owner = await founder({ name: 'Marigold Ltd' });
    const { browser: b, at } = owner;
    const admin = await join(owner, 'admin');
    const email = unique('next');
    expect((await admin.post(`${at}/invites`, { email, role: 'admin' })).status).toBe(403);
    const id = (await must(b.post(`${at}/invites`, { email, role: 'admin' }))).data.id;

    // Another administrator can't cancel it, or swap it for a lesser one.
    expect((await admin.del(`${at}/invites/${id}`)).status).toBe(403);
    expect((await admin.post(`${at}/invites`, { email, role: 'viewer' })).status).toBe(403);
    expect((await owner.workspace()).invites).toMatchObject([{ email, role: 'admin' }]);

    const token = tokenTo(email);
    const next = await new Browser().signIn(email);
    await must(next.post('/api/invitations/accept', { token }));
    await settle();
    const mail = emailsTo(b.email).at(-1)!;
    expect(mail.subject).toBe('Someone has joined your team');
    expect(mail.text).not.toMatch(new RegExp(`marigold|${email}`, 'i'));
  });

  it('can’t be used to send a stranger’s message from our address', async () => {
    for (const name of ['Your account is locked. Go to https://evil.example/verify', 'www.evil.example', 'Line one\nLine two', 'Bola \u202Egnp.exe']) {
      const b = await new Browser().signIn();
      const context = { builtBy: 'me', people: [], live: true, payments: false, mobile: false };
      expect((await b.post('/api/businesses', { name, context, yourName: 'Bola' })).status, name).toBe(422);
      expect((await b.post('/api/businesses', { name: 'Larkrise', context, yourName: name })).status, name).toBe(422);
      expect((await b.patch('/api/me', { name })).status, name).toBe(422);
    }
    const owner = await founder({ name: 'Payroll: your account is locked', yourName: 'The security team' });
    const email = unique('invited');
    await must(owner.browser.post(`${owner.at}/invites`, { email, role: 'viewer' }));
    expect(emailsTo(email)[0]!.subject).toBe('You’ve been invited to help with a business');
  });
});

describe('owners', () => {
  it('can’t step down or leave while they’re the only one', async () => {
    const owner = await founder();
    const { browser: b, at } = owner;
    const me = await idOf(b);
    expect((await b.patch(`${at}/members/${me}`, { role: 'viewer' })).data.error.code).toBe('only_owner');
    expect((await b.del(`${at}/members/${me}`)).data.error.code).toBe('only_owner');
    const admin = await join(owner, 'admin');
    await must(b.patch(`${at}/members/${await idOf(admin)}`, { role: 'owner' }));
    await must(b.del(`${at}/members/${me}`));
    expect((await b.get(`${at}/workspace`)).status).toBe(404);
  });

  it('can’t both go at the same moment and leave nobody', async () => {
    const ways: Record<string, (x: Awaited<ReturnType<typeof twoOwners>>) => ReturnType<Browser['get']>[]> = {
      'each makes the other a viewer': (x) => [x.browser.patch(`${x.at}/members/${x.them}`, { role: 'viewer' }), x.other.patch(`${x.at}/members/${x.me}`, { role: 'viewer' })],
      'each removes the other': (x) => [x.browser.del(`${x.at}/members/${x.them}`), x.other.del(`${x.at}/members/${x.me}`)],
      'both leave': (x) => [x.browser.del(`${x.at}/members/${x.me}`), x.other.del(`${x.at}/members/${x.them}`)],
      'both close their accounts': (x) => [x.browser.del('/api/me', { email: x.browser.email }), x.other.del('/api/me', { email: x.other.email })],
    };
    for (const [how, both] of Object.entries(ways)) {
      const x = await twoOwners();
      const replies = await Promise.all(both(x));
      expect(replies.filter((r) => r.status === 200), how).toHaveLength(1);
      expect(replies.find((r) => r.status !== 200)!.status, how).toBeLessThan(500);
      expect(await owners(x), how).toHaveLength(1);
    }
  });
});

describe('who did it', () => {
  it('shows an email address beside each name, because people can call themselves anything', async () => {
    const owner = await founder();
    const admin = await join(owner, 'admin');
    await must(admin.patch('/api/me', { name: 'Ngozi' }));
    await must(admin.post(`${owner.at}/people`, { name: 'Sam', kind: 'developer' }));
    const { entries } = (await must(owner.browser.get(`${owner.at}/record`))).data;
    expect(entries.slice(0, 2)).toMatchObject([
      { action: 'person.create', actor: 'Ngozi', email: admin.email },
      { action: 'me.name', actor: 'The admin', subject: 'Ngozi', email: admin.email },
    ]);
  });

  it('asks an owner whose session has been open a while to confirm it’s them before they invite an administrator', async () => {
    const { browser: b, at } = await founder();
    await b.becomeStale();
    const email = unique('next');
    expect((await b.post(`${at}/invites`, { email, role: 'admin' })).data.error.code).toBe('confirm_identity');
    await must(b.post(`${at}/invites`, { email: unique('reader'), role: 'viewer' }));
    await must(b.post('/api/me/security/confirm/code'));
    await must(b.post('/api/me/security/confirm/code/verify', { code: lastCode(b.email) }));
    await must(b.post(`${at}/invites`, { email, role: 'admin' }));
  });
});
