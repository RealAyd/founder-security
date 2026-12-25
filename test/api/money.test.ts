import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hmac } from '../../src/worker/lib/crypto.ts';
import { readStripeEvent } from '../../src/worker/lib/stripe.ts';
import { Browser, db, founder, must, rows, staffMember } from './world.ts';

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
const paidEvent = (session: string, pence: number, more = {}) => ({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: session, payment_status: 'paid', amount_total: pence, currency: 'gbp', ...more } } });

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

  it('can be cancelled by the customer before it is paid', async () => {
    const { browser: b, at } = await founder({ plan: 'free' });
    const { data } = await must(b.post(`${at}/orders`, { item: 'essentials' }));
    await must(b.post(`${at}/orders/${data.orderId}/cancel`));
    expect((await b.post(`${at}/orders/${data.orderId}/cancel`)).status).toBe(404);
    expect((await must(b.get(`${at}/orders`))).data.orders[0].status).toBe('cancelled');
    expect(await db.prepare('select 1 as ok').first('ok')).toBe(1);
  });
});
