import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as t from '../../src/worker/db/schema.ts';
import { hmac } from '../../src/worker/lib/crypto.ts';
import { readStripeEvent } from '../../src/worker/lib/stripe.ts';
import { markPaid } from '../../src/worker/routes/billing.ts';
import { Browser, db, emailsTo, founder, must, rows, settle, staffMember } from './world.ts';

const SECRET = 'whsec_test_only';
const turnCardsOn = () => Object.assign(env, { STRIPE_SECRET_KEY: 'test-only', STRIPE_WEBHOOK_SECRET: SECRET });
const turnCardsOff = () => { for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']) delete (env as unknown as Record<string, unknown>)[k]; };
afterEach(() => { turnCardsOff(); vi.unstubAllGlobals(); });

async function signed(event: unknown, options: { secret?: string; at?: number; extra?: string } = {}) {
  const payload = JSON.stringify(event);
  const at = options.at ?? Math.floor(Date.now() / 1000);
  return { payload, header: `t=${at},${options.extra ?? ''}v1=${await hmac(options.secret ?? SECRET, `${at}.${payload}`)}` };
}
const tell = async (event: unknown, options?: Parameters<typeof signed>[1]) => {
  const { payload, header } = await signed(event, options);
  return new Browser().send('POST', '/api/stripe/webhook', payload, { 'stripe-signature': header, origin: '', 'sec-fetch-site': '' });
};
const paidEvent = (session: string, pence: number, more = {}) => ({ id: 'evt_1', type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: { id: session, payment_status: 'paid', amount_total: pence, currency: 'gbp', ...more } } });

describe('paying by card', () => {
  it('sends the customer to Stripe, and gives them the plan only when Stripe confirms the payment', async () => {
    turnCardsOn();
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { calls.push({ url, init }); return Response.json({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }); });
    const { browser: b, at, bid, workspace } = await founder({ plan: 'free' });
    const { data } = await must(b.post(`${at}/orders`, { item: 'secure' }));
    expect(data.url).toBe('https://checkout.stripe.com/c/pay/cs_test_1');
    const form = calls[0]!.init.body as URLSearchParams;
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('24900');
    expect(form.get('line_items[0][price_data][currency]')).toBe('gbp');
    expect(form.get('client_reference_id')).toBe(data.orderId);
    expect(form.get('success_url')).toBe(`http://localhost:5173/app/settings/billing?paid=${data.orderId}`);

    // Coming back from the payment page proves nothing by itself.
    expect((await workspace()).business.plan).toBe('free');
    expect((await tell(paidEvent('cs_test_1', 24900))).data).toEqual({ received: true });
    expect((await workspace()).business.plan).toBe('secure');
    expect((await workspace()).requests).toMatchObject([{ kind: 'setup', status: 'requested' }]);

    // Stripe can send the same message more than once.
    await must(tell(paidEvent('cs_test_1', 24900)));
    expect((await workspace()).requests).toHaveLength(1);
    expect(await rows(`select id from audit_log where business_id = ? and action = 'order.paid'`, bid)).toHaveLength(1);
    expect((await b.post(`${at}/orders`, { item: 'essentials' })).data.error.code).toBe('already_have');
  });

  it('ignores messages that are not from Stripe, are old, or do not match the order', async () => {
    turnCardsOn();
    vi.stubGlobal('fetch', async () => Response.json({ id: `cs_test_${crypto.randomUUID()}`, url: 'https://checkout.stripe.com/x' }));
    const { browser: b, at, bid, workspace } = await founder({ plan: 'free' });
    await must(b.post(`${at}/orders`, { item: 'essentials' }));
    const session = (await rows<{ stripe_session: string }>('select stripe_session from orders where business_id = ?', bid))[0]!.stripe_session;
    const old = Math.floor(Date.now() / 1000) - 600;
    expect((await tell(paidEvent(session, 4900), { secret: 'whsec_wrong' })).status).toBe(400);
    expect((await tell(paidEvent(session, 4900), { at: old })).status).toBe(400);
    expect((await new Browser().send('POST', '/api/stripe/webhook', JSON.stringify(paidEvent(session, 4900)), {})).status).toBe(400);
    expect((await tell(paidEvent(session, 100))).status).toBe(409);
    expect((await tell(paidEvent(session, 4900, { currency: 'ngn' }))).status).toBe(409);
    expect((await tell(paidEvent('cs_unknown', 4900))).status).toBe(404);
    expect((await tell(paidEvent(session, 4900, { payment_status: 'unpaid' }))).status).toBe(200);
    expect((await workspace()).business.plan).toBe('free');
    // A bank payment that clears later arrives as a different message.
    await must(tell({ ...paidEvent(session, 4900), type: 'checkout.session.async_payment_succeeded' }));
    expect((await workspace()).business.plan).toBe('essentials');
  });

  it('tells our staff when a payment has nothing to belong to, instead of asking Stripe to try for ever', async () => {
    turnCardsOn();
    const support = await staffMember('support');
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const event = { ...paidEvent('cs_deleted', 24900), created: Math.floor(Date.now() / 1000) - 3600 };
    expect((await tell(event)).data).toEqual({ received: true });
    expect(emailsTo(support.email).at(-1)!.subject).toBe('A payment doesn’t match any order');
  });

  it('records a payment whole or not at all, and once however often it’s told', async () => {
    const { browser: b, at, bid } = await founder({ plan: 'free' });
    const { data } = await must(b.post(`${at}/orders`, { item: 'secure' }));
    const d = drizzle(db);
    const [order] = await d.select().from(t.orders).where(eq(t.orders.id, data.orderId));
    const state = async () => ({
      order: (await rows('select status, request_id is not null as linked from orders where id = ?', data.orderId))[0], plan: (await rows('select plan from businesses where id = ?', bid))[0]!.plan,
      sessions: (await rows('select id from service_requests where business_id = ?', bid)).length, entries: (await rows(`select id from audit_log where business_id = ? and action = 'order.paid'`, bid)).length,
    });
    const stripe = { actorId: null, actor: 'Stripe', staff: false };
    // The database goes away halfway through, the way a dropped connection would.
    const broken = new Proxy(d, { get: (target, key) => (key === 'batch' ? async () => { throw new Error('D1_ERROR: Network connection lost.'); } : Reflect.get(target, key)) });
    await expect(markPaid(broken, order!, stripe)).rejects.toThrow('Network connection lost');
    expect(await state()).toEqual({ order: { status: 'pending', linked: 0 }, plan: 'free', sessions: 0, entries: 0 });
    const again = await Promise.all([markPaid(d, order!, stripe), markPaid(d, order!, stripe), markPaid(d, order!, stripe)]);
    expect(again.toSorted()).toEqual([false, false, true]);
    expect(await state()).toEqual({ order: { status: 'paid', linked: 1 }, plan: 'secure', sessions: 1, entries: 1 });
  });

  it('checks the signature the way Stripe describes it', async () => {
    const now = 1_800_000_000;
    const event = paidEvent('cs', 1);
    const { payload, header } = await signed(event, { at: now });
    expect(await readStripeEvent(SECRET, header, payload, now)).toEqual(event);
    expect(await readStripeEvent(SECRET, header, `${payload} `, now)).toBeNull();
    const twoKeys = await signed(event, { at: now, extra: `v1=${'0'.repeat(64)},v0=abc,` });
    expect(await readStripeEvent(SECRET, twoKeys.header, payload, now)).toEqual(event);
    expect(await readStripeEvent(SECRET, header.replace('v1=', 'v0='), payload, now)).toBeNull();
    for (const bad of [undefined, '', 't=', 'v1=abc', `t=abc,v1=${'0'.repeat(64)}`]) expect(await readStripeEvent(SECRET, bad, payload, now)).toBeNull();
  });

  it('says so, and records nothing, if the payment page cannot be opened', async () => {
    turnCardsOn();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }));
    const { browser: b, at, bid } = await founder({ plan: 'free' });
    const res = await b.post(`${at}/orders`, { item: 'essentials' });
    expect(res.status).toBe(503);
    expect(res.data.error.message).toContain('You have not been charged');
    expect(await rows('select id from orders where business_id = ?', bid)).toHaveLength(0);
  });
});

describe('paying by invoice', () => {
  it('waits for staff to confirm the money arrived, and a refund takes the plan back', async () => {
    const { browser: b, at, bid, workspace } = await founder({ plan: 'free' });
    const { data } = await must(b.post(`${at}/orders`, { item: 'essentials' }));
    expect(data.url).toBeNull();
    const support = await staffMember('support');
    const list = (await must(support.get('/api/staff/orders'))).data.orders;
    expect(list.find((o: { id: string }) => o.id === data.orderId)).toMatchObject({ name: 'Founder Essentials', pence: 4900, method: 'invoice', status: 'pending', contact: b.email });
    await must(support.post(`/api/staff/orders/${data.orderId}/paid`));
    expect((await support.post(`/api/staff/orders/${data.orderId}/paid`)).status).toBe(409);
    expect((await workspace()).business.plan).toBe('essentials');
    expect((await support.post(`/api/staff/orders/${data.orderId}/refunded`)).data.error.code).toBe('not_allowed');
    const admin = await staffMember('admin');
    await must(admin.post(`/api/staff/orders/${data.orderId}/refunded`));
    expect((await workspace()).business.plan).toBe('free');
    expect(await rows(`select staff from audit_log where business_id = ? and action in ('order.paid', 'order.refund')`, bid)).toEqual([{ staff: 1 }, { staff: 1 }]);
  });

  it('says who recorded a payment, whatever they call themselves', async () => {
    const { browser: b, at, bid } = await founder({ plan: 'free' });
    const { data } = await must(b.post(`${at}/orders`, { item: 'essentials' }));
    const support = await staffMember('support');
    const id = (await must(support.get('/api/me'))).data.user.id;
    await must(support.patch('/api/me', { name: 'Stripe' }));
    await must(support.post(`/api/staff/orders/${data.orderId}/paid`));
    expect(await rows(`select actor, actor_id, staff from audit_log where business_id = ? and action = 'order.paid'`, bid)).toEqual([{ actor: 'Stripe', actor_id: id, staff: 1 }]);
    const ours = (await must((await staffMember('admin')).get('/api/staff/record'))).data.entries;
    expect(ours.find((e: { action: string; business: string }) => e.action === 'order.paid')).toMatchObject({ email: support.email });
    // A customer sees that it was one of us, but never our address.
    expect((await must(b.get(`${at}/record`))).data.entries[0]).toMatchObject({ action: 'order.paid', staff: true, email: null });
  });

  it('falls back to whatever is still paid for when an order is refunded, and takes back the session that came with it', async () => {
    const { browser: b, at, workspace } = await founder({ plan: 'free' });
    const support = await staffMember('support');
    const admin = await staffMember('admin');
    const buy = async (item: string) => { const { data } = await must(b.post(`${at}/orders`, { item })); await must(support.post(`/api/staff/orders/${data.orderId}/paid`)); return data.orderId as string; };
    const essentials = await buy('essentials');
    const secure = await buy('secure');
    expect(await workspace()).toMatchObject({ business: { plan: 'secure' }, requests: [{ kind: 'setup', status: 'requested' }] });
    await must(admin.post(`/api/staff/orders/${secure}/refunded`));
    expect((await admin.post(`/api/staff/orders/${secure}/refunded`)).data.error.code).toBe('wrong_step');
    expect(await workspace()).toMatchObject({ business: { plan: 'essentials' }, requests: [{ kind: 'setup', status: 'closed', paidAt: null }] });
    await must(admin.post(`/api/staff/orders/${essentials}/refunded`));
    expect((await workspace()).business.plan).toBe('free');
  });

  it('keeps work paid for while one of two payments for it still stands', async () => {
    turnCardsOn();
    vi.stubGlobal('fetch', async () => Response.json({ id: `cs_test_${crypto.randomUUID()}`, url: 'https://checkout.stripe.com/x' }));
    const { browser: b, at, bid } = await founder();
    const support = await staffMember('support');
    await db.prepare(`insert into service_requests (id, business_id, kind, status, details, scope_text, quote_pence, reviewer, authorised_at, created_at) values ('req_twice', ?, 'remediation', 'authorised', 'Fix it', 'All of it', 10000, 'Sam', '2026-01-06T09:00:00.000Z', '2026-01-05T09:00:00.000Z')`).bind(bid).run();
    // Two payment pages left open, and both of them paid.
    const orders = [(await must(b.post(`${at}/requests/req_twice/pay`))).data.orderId, (await must(b.post(`${at}/requests/req_twice/pay`))).data.orderId];
    for (const { stripe_session } of await rows<{ stripe_session: string }>('select stripe_session from orders where business_id = ?', bid)) await must(tell(paidEvent(stripe_session, 10000)));
    // Nobody meant to pay twice, so we're told to send one back.
    await settle();
    expect(emailsTo(support.email).slice(-2).map((m) => m.subject)).toEqual(['A payment was received', 'A payment came in twice']);
    const paid = async () => (await rows(`select paid_at is not null as yes from service_requests where id = 'req_twice'`))[0]!.yes;
    const status = async () => (await rows(`select status from service_requests where id = 'req_twice'`))[0]!.status;
    const admin = await staffMember('admin');
    expect(await paid()).toBe(1);
    await must(admin.post(`/api/staff/orders/${orders[0]}/refunded`));
    expect([await paid(), await status()]).toEqual([1, 'authorised']);
    await must(admin.post(`/api/staff/orders/${orders[1]}/refunded`));
    expect([await paid(), await status()]).toEqual([0, 'closed']);
  });

  it('doesn’t ask again for money that has gone back, or let go of work that’s been paid for', async () => {
    const { browser: b, at, bid, workspace } = await founder();
    const [support, reviewer, admin] = [await staffMember('support'), await staffMember('reviewer'), await staffMember('admin')];
    const agreed = (id: string) => db.prepare(`insert into service_requests (id, business_id, kind, status, details, scope_text, quote_pence, reviewer, authorised_at) values (?, ?, 'remediation', 'authorised', 'Fix it', 'All of it', 10000, 'Sam', '2026-01-06T09:00:00.000Z')`).bind(id, bid).run();
    const move = (id: string, to: string) => reviewer.post(`/api/staff/requests/${id}/move`, { to });
    const state = async (id: string) => { const r = (await workspace()).requests.find((x) => x.id === id)!; return [r.status, r.paidAt !== null]; };
    const pay = async (id: string) => (await must(b.post(`${at}/requests/${id}/pay`))).data.orderId as string;

    // Paid, then refunded before we start: it's over.
    await agreed('req_early');
    const early = await pay('req_early');
    await must(support.post(`/api/staff/orders/${early}/paid`));
    expect((await move('req_early', 'closed')).data.error.code).toBe('wrong_step');
    await must(admin.post(`/api/staff/orders/${early}/refunded`));
    expect(await state('req_early')).toEqual(['closed', false]);
    expect((await b.post(`${at}/requests/req_early/pay`)).data.error.code).toBe('not_ready');

    // Refunded part-way: we say when it ends, and nobody is asked to pay again.
    await agreed('req_partway');
    const partway = await pay('req_partway');
    await must(support.post(`/api/staff/orders/${partway}/paid`));
    await must(move('req_partway', 'active'));
    await must(admin.post(`/api/staff/orders/${partway}/refunded`));
    expect(await state('req_partway')).toEqual(['active', false]);
    expect((await b.post(`${at}/requests/req_partway/pay`)).data.error.code).toBe('not_ready');
    await must(move('req_partway', 'closed'));

    // Never paid: closing it cancels the invoice, so a payment can't be recorded against it afterwards.
    await agreed('req_unpaid');
    const unpaid = await pay('req_unpaid');
    await must(move('req_unpaid', 'closed'));
    expect(await rows('select status from orders where id = ?', unpaid)).toEqual([{ status: 'cancelled' }]);
    expect((await support.post(`/api/staff/orders/${unpaid}/paid`)).status).toBe(409);
    expect(await state('req_unpaid')).toEqual(['closed', false]);
  });

  it('doesn’t start a payment for work we close at the same moment', async () => {
    turnCardsOn();
    const { browser: b, at, bid } = await founder();
    const reviewer = await staffMember('reviewer');
    await db.prepare(`insert into service_requests (id, business_id, kind, status, details, scope_text, quote_pence, reviewer, authorised_at) values ('req_opening', ?, 'remediation', 'authorised', 'Fix it', 'All of it', 10000, 'Sam', '2026-01-06T09:00:00.000Z')`).bind(bid).run();
    // We close it while Stripe is still making the payment page.
    vi.stubGlobal('fetch', async () => {
      await must(reviewer.post('/api/staff/requests/req_opening/move', { to: 'closed' }));
      return Response.json({ id: `cs_test_${crypto.randomUUID()}`, url: 'https://checkout.stripe.com/x' });
    });
    expect((await b.post(`${at}/requests/req_opening/pay`)).data.error?.code).toBe('changed');
    expect(await rows(`select status from orders where request_id = 'req_opening'`)).toEqual([]);
  });

  it('tells us when somebody pays by card for work we’ve just closed', async () => {
    turnCardsOn();
    vi.stubGlobal('fetch', async () => Response.json({ id: `cs_test_${crypto.randomUUID()}`, url: 'https://checkout.stripe.com/x' }));
    const { browser: b, at, bid } = await founder();
    const [support, reviewer] = [await staffMember('support'), await staffMember('reviewer')];
    await db.prepare(`insert into service_requests (id, business_id, kind, status, details, scope_text, quote_pence, reviewer, authorised_at) values ('req_crossed', ?, 'remediation', 'authorised', 'Fix it', 'All of it', 10000, 'Sam', '2026-01-06T09:00:00.000Z')`).bind(bid).run();
    await must(b.post(`${at}/requests/req_crossed/pay`));
    await must(reviewer.post('/api/staff/requests/req_crossed/move', { to: 'closed' }));
    const [order] = await rows<{ stripe_session: string }>(`select stripe_session from orders where request_id = 'req_crossed'`);
    vi.unstubAllGlobals();
    await must(tell(paidEvent(order!.stripe_session, 10000)));
    await settle();
    expect(emailsTo(support.email).at(-1)!.subject).toBe('A payment came in for work we’ve closed');
  });

  it('gives one invoice for each thing, even when it’s asked for twice at once', async () => {
    const { browser: b, at } = await founder({ plan: 'free' });
    const replies = await Promise.all([1, 2, 3].map(() => b.post(`${at}/orders`, { item: 'essentials' })));
    expect(replies.map((r) => r.status).toSorted()).toEqual([200, 409, 409]);
    expect((await must(b.get(`${at}/orders`))).data.orders).toHaveLength(1);
  });

  it('can be cancelled by the customer before it is paid', async () => {
    const { browser: b, at } = await founder({ plan: 'free' });
    const { data } = await must(b.post(`${at}/orders`, { item: 'essentials' }));
    await must(b.post(`${at}/orders/${data.orderId}/cancel`));
    expect((await b.post(`${at}/orders/${data.orderId}/cancel`)).status).toBe(404);
    expect((await must(b.get(`${at}/orders`))).data.orders[0].status).toBe('cancelled');
    expect(await db.prepare('select 1 as ok').first('ok')).toBe(1);
  });
});
