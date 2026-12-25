import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { brand } from '../../shared/brand.ts';
import { REQUEST_KINDS, type StaffRole } from '../../shared/model.ts';
import { type Offer, OFFERS, offer, PLAN_IDS } from '../../shared/plans.ts';
import * as t from '../db/schema.ts';
import { type AppEnv, features } from '../env.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, callerIp, type Ctx, type Db, iso, managers, MINUTE, notFound, owners, Problem } from '../lib/http.ts';
import { limit, within } from '../lib/limits.ts';
import { type Mail, tryMail } from '../lib/mail.ts';
import { createCheckout, readStripeEvent } from '../lib/stripe.ts';
import { audit, type By, changedSince, entry, refused, run, type Statement, still } from '../lib/write.ts';

type Order = typeof t.orders.$inferSelect;
export const orderName = (o: Pick<Order, 'item'>) => offer(o.item)?.name ?? (REQUEST_KINDS as Record<string, string>)[o.item] ?? 'Order';

/** Emails the people here who deal with this kind of thing. Administrators always hear. It never says which customer it's about. */
async function emailStaff(env: AppEnv, db: Db, roles: StaffRole[], subject: string, line: string, path: string): Promise<void> {
  const people = await db.select({ email: t.users.email }).from(t.staff).innerJoin(t.users, eq(t.users.id, t.staff.userId)).where(inArray(t.staff.role, ['admin', ...roles]));
  await tryMail(env, people.map((p): Mail => ({ to: p.email, subject, lines: [line], button: { label: 'Open the staff console', path }, footer: 'Sent to staff only.' })));
}
/** The same, for something a customer or a visitor has just done. After twenty in an hour the emails stop. The console still shows all of it. */
export async function tellStaff(c: Ctx, roles: StaffRole[], subject: string, line: string, path: string): Promise<void> {
  if (await within(c, 'tell-staff', c.get('user')?.id ?? callerIp(c), 20, 60)) c.executionCtx.waitUntil(emailStaff(c.env, c.get('db'), roles, subject, line, path));
}

/** Saves all of it or none of it. False when the order had already moved on, so there was nothing left to do. */
async function settle(db: Db, statements: Statement[]): Promise<boolean> {
  try {
    await db.batch(statements as [Statement, ...Statement[]]);
    return true;
  } catch (error) {
    if (refused(error)) return false;
    throw error;
  }
}

/** Records a payment once, however many times we're told about it, and gives the customer what they bought. */
export function markPaid(db: Db, order: Order, by: By): Promise<boolean> {
  const { id, businessId, requestId } = order;
  const now = iso();
  const grants = offer(order.item)?.grants;
  // Founder Secure includes a guided session, so it joins the queue as soon as it's paid for.
  const session = order.item === 'secure' ? newId('req') : null;
  return settle(db, [
    entry(db, businessId, by, 'order.paid', orderName(order), still(t.orders, id, 'pending')),
    ...(session ? [db.insert(t.requests).values({ id: session, businessId, kind: 'setup', details: 'The guided session included with Founder Secure.', paidAt: now })] : []),
    db.update(t.orders).set({ status: 'paid', paidAt: now, ...(session ? { requestId: session } : {}) }).where(eq(t.orders.id, id)),
    // A payment can only move a business up. Buying a smaller plan later never takes anything away.
    ...(grants ? [db.update(t.businesses).set({ plan: grants }).where(and(eq(t.businesses.id, businessId), inArray(t.businesses.plan, PLAN_IDS.slice(0, PLAN_IDS.indexOf(grants)))))] : []),
    ...(requestId ? [db.update(t.requests).set({ paidAt: now }).where(and(eq(t.requests.id, requestId), eq(t.requests.businessId, businessId)))] : []),
  ]);
}

/** Records that money was returned. The business keeps the best plan it has still paid for. */
export function markRefunded(db: Db, order: Order, by: By): Promise<boolean> {
  const { id, businessId, requestId } = order;
  const grants = offer(order.item)?.grants;
  // Worked out as it's saved, best plan first, so two refunds at once can't leave behind a plan that nobody has paid for.
  const stillPaid = PLAN_IDS.toReversed().flatMap((plan) => (Object.values(OFFERS) as Offer[]).filter((o) => o.grants === plan)
    .map((o) => sql`when exists (select 1 from orders where business_id = ${businessId} and item = ${o.id} and status = 'paid') then ${plan}`));
  return settle(db, [
    entry(db, businessId, by, 'order.refund', orderName(order), still(t.orders, id, 'paid')),
    db.update(t.orders).set({ status: 'refunded' }).where(eq(t.orders.id, id)),
    ...(grants ? [db.update(t.businesses).set({ plan: sql`case ${sql.join(stillPaid, sql` `)} else 'free' end` }).where(eq(t.businesses.id, businessId))] : []),
    // Unless another payment for the same work still stands, it isn't paid for. If we haven't started it, it isn't going ahead either.
    ...(requestId ? [db.update(t.requests).set({ paidAt: null, status: sql`case when status in ('requested', 'scoping', 'quoted', 'authorised') then 'closed' else status end` })
      .where(and(eq(t.requests.id, requestId), sql`not exists (select 1 from orders where request_id = ${requestId} and status = 'paid')`))] : []),
  ]);
}

/** Starts a payment: by card if Stripe is set up, otherwise as a request for an invoice. */
export async function placeOrder(c: Ctx, order: { item: string; pence: number; requestId?: string; back: string }) {
  const { item, pence, requestId = null, back } = order;
  await limit(c, 'order', c.get('user').id, 20, 60);
  const db = c.get('db');
  const bid = c.get('business').id;
  const id = newId('ord');
  const card = features(c.env).cards;
  const session = card ? await createCheckout(c.env, { id, pence, name: `${brand.name}: ${orderName(order)}`, email: c.get('user').email, back }) : null;
  // One unpaid invoice for each thing. A card payment that was started and never finished doesn't count.
  const first = card ? sql`true` : sql`(select count(*) from orders where business_id = ${bid} and item = ${item} and request_id is ${requestId} and method = 'invoice' and status = 'pending') = 1`;
  await run(c, [
    db.insert(t.orders).values({ id, businessId: bid, item, requestId, pence, method: card ? 'card' : 'invoice', stripeSession: session?.id ?? null, orderedBy: c.get('user').id }),
    // Work has to be waiting for payment still, in case we're closing it at this very moment.
    audit(c, 'order.create', orderName(order), { onlyIf: requestId ? sql`${first} and ${still(t.requests, requestId, 'authorised')}` : first }),
  ], card ? changedSince() : new Problem(409, 'invoice_sent', requestId ? 'You’ve already asked for an invoice, or we’ve just closed this request. Reload the page to see which.' : 'You’ve already asked for an invoice for this.'));
  if (!card) await tellStaff(c, ['support'], 'An invoice is needed', `A customer has ordered ${orderName(order)} and asked for an invoice.`, '/app/staff/orders');
  return { orderId: id, url: session?.url ?? null };
}

export const billing = new Hono<App>()
  .get('/', managers, async (c) => {
    const rows = await c.get('db').select({ id: t.orders.id, item: t.orders.item, requestId: t.orders.requestId, pence: t.orders.pence, method: t.orders.method, status: t.orders.status, createdAt: t.orders.createdAt, paidAt: t.orders.paidAt })
      .from(t.orders).where(eq(t.orders.businessId, c.get('business').id)).orderBy(desc(t.orders.createdAt)).limit(100);
    return c.json({ orders: rows.map((o) => ({ ...o, name: orderName(o) })) });
  })
  .post('/', owners, async (c) => {
    const { item } = await body(c, z.object({ item: z.enum(['essentials', 'secure']) }));
    const chosen = OFFERS[item];
    if (PLAN_IDS.indexOf(c.get('business').plan) >= PLAN_IDS.indexOf(chosen.grants)) throw new Problem(409, 'already_have', `${c.get('business').name} already has ${chosen.name}.`);
    return c.json(await placeOrder(c, { item, pence: chosen.pence, back: '/app/settings/billing' }));
  })
  .post('/:id/cancel', owners, async (c) => {
    const db = c.get('db');
    const [row] = await db.select({ order: t.orders, step: t.requests.status }).from(t.orders).leftJoin(t.requests, eq(t.requests.id, t.orders.requestId))
      .where(and(eq(t.orders.id, c.req.param('id')), eq(t.orders.businessId, c.get('business').id), eq(t.orders.status, 'pending'), eq(t.orders.method, 'invoice'))).limit(1);
    if (!row) throw notFound('That order');
    const { id, requestId } = row.order;
    // Once the work has begun, what's owed is something for two people to talk about.
    if (requestId && row.step !== 'authorised') throw new Problem(409, 'under_way', 'We’ve already started this work, so it can’t be cancelled here. Send us a message about it instead.');
    await run(c, [
      audit(c, 'order.cancel', orderName(row.order), { onlyIf: requestId ? sql`${still(t.orders, id, 'pending')} and ${still(t.requests, requestId, 'authorised')}` : still(t.orders, id, 'pending') }),
      db.update(t.orders).set({ status: 'cancelled' }).where(eq(t.orders.id, id)),
    ], changedSince());
    return c.json({ ok: true });
  });

/** Stripe calls this. It carries no cookie, so the signature is what proves who is speaking. */
export const stripeWebhook = new Hono<App>().post('/', async (c) => {
  if (!c.env.STRIPE_WEBHOOK_SECRET) throw notFound();
  const event = await readStripeEvent(c.env.STRIPE_WEBHOOK_SECRET, c.req.header('stripe-signature'), await c.req.text());
  if (!event) throw new Problem(400, 'bad_signature', 'The signature did not match.');
  const session = event.data.object;
  const paid = event.type === 'checkout.session.async_payment_succeeded' || (event.type === 'checkout.session.completed' && session.payment_status === 'paid');
  if (paid) {
    const db = c.get('db');
    const [order] = await db.select().from(t.orders).where(eq(t.orders.stripeSession, session.id)).limit(1);
    if (!order) {
      // Payment can arrive a moment before our own record is saved, and an error makes Stripe try again shortly. When it
      // still can't be found minutes later, the customer has probably deleted their business. Somebody has to return the money.
      if (Date.now() - event.created * 1000 < 10 * MINUTE) throw notFound('That order');
      console.error(JSON.stringify({ event: 'payment_unknown' }));
      await emailStaff(c.env, db, ['support'], 'A payment doesn’t match any order', 'Stripe has taken a payment for an order we no longer have. Find it in Stripe, and refund it if the customer has gone.', '/app/staff/orders');
      return c.json({ received: true });
    }
    if (session.amount_total !== order.pence || session.currency !== 'gbp') {
      console.error(JSON.stringify({ event: 'payment_mismatch', order: order.id }));
      throw new Problem(409, 'mismatch', 'The amount does not match the order.');
    }
    if (await markPaid(db, order, { actorId: null, actor: 'Stripe', staff: false })) {
      const [[work], [same]] = await db.batch([
        db.select({ status: t.requests.status }).from(t.requests).where(eq(t.requests.id, order.requestId ?? '')),
        db.select({ paid: count() }).from(t.orders).where(and(eq(t.orders.businessId, order.businessId), eq(t.orders.item, order.item), eq(t.orders.status, 'paid'), order.requestId ? eq(t.orders.requestId, order.requestId) : undefined)),
      ]);
      // They can have the payment page open while we close the request, or have two of them open and pay on both.
      const [subject, line] = work?.status === 'closed' ? ['A payment came in for work we’ve closed', `${orderName(order)} was paid for after the request was closed. Refund it in Stripe, and then record the refund.`]
        : same!.paid > 1 ? ['A payment came in twice', `${orderName(order)} has been paid for twice. Refund one of the payments in Stripe, and then record the refund.`]
        : ['A payment was received', `${orderName(order)} has been paid for.`];
      c.executionCtx.waitUntil(emailStaff(c.env, db, ['support'], subject, line, '/app/staff/orders'));
    }
  }
  return c.json({ received: true });
});
