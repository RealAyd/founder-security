import { and, desc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { brand } from '../../shared/brand.ts';
import { REQUEST_KINDS } from '../../shared/model.ts';
import { OFFERS, offer, PLAN_IDS, type PlanId } from '../../shared/plans.ts';
import * as t from '../db/schema.ts';
import { type AppEnv, features } from '../env.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, type Db, iso, managers, notFound, owners, Problem } from '../lib/http.ts';
import { type Mail, tryMail } from '../lib/mail.ts';
import { createCheckout, readStripeEvent } from '../lib/stripe.ts';
import { audit, run, type Statement } from '../lib/write.ts';

type Order = typeof t.orders.$inferSelect;
export const orderName = (o: Pick<Order, 'item'>) => offer(o.item)?.name ?? (REQUEST_KINDS as Record<string, string>)[o.item] ?? 'Order';

/** Tells our own administrators that something is waiting. No customer details beyond the business name. */
export async function tellStaff(env: AppEnv, db: Db, subject: string, line: string, path: string): Promise<void> {
  const admins = await db.select({ email: t.users.email }).from(t.staff).innerJoin(t.users, eq(t.users.id, t.staff.userId));
  await tryMail(env, admins.map((a): Mail => ({ to: a.email, subject, lines: [line], button: { label: 'Open the staff console', path }, footer: 'Sent to staff only.' })));
}

/** Records a payment once, however many times we are told about it, and gives the customer what they bought. */
export async function markPaid(db: Db, order: Order, actor: string): Promise<boolean> {
  const now = iso();
  const [changed] = await db.update(t.orders).set({ status: 'paid', paidAt: now }).where(and(eq(t.orders.id, order.id), eq(t.orders.status, 'pending'))).returning({ id: t.orders.id });
  if (!changed) return false;
  const grants = offer(order.item)?.grants;
  const statements: Statement[] = [
    db.insert(t.auditLog).values({ id: newId('log'), businessId: order.businessId, actor, staff: actor !== 'Stripe', action: 'order.paid', subject: orderName(order) }),
  ];
  if (grants) {
    // A payment can only move a business up. Buying a smaller plan later never takes anything away.
    const lower = PLAN_IDS.slice(0, PLAN_IDS.indexOf(grants)) as PlanId[];
    statements.push(db.update(t.businesses).set({ plan: grants }).where(and(eq(t.businesses.id, order.businessId), sql`${t.businesses.plan} in ${lower}`)));
  }
  // Founder Secure includes a guided session, so it joins the queue as soon as it is paid for.
  if (order.item === 'secure') statements.push(db.insert(t.requests).values({ id: newId('req'), businessId: order.businessId, kind: 'setup', details: 'The guided session included with Founder Secure.', paidAt: now }));
  if (order.requestId) statements.push(db.update(t.requests).set({ paidAt: now }).where(and(eq(t.requests.id, order.requestId), eq(t.requests.businessId, order.businessId))));
  await db.batch(statements as [Statement, ...Statement[]]);
  return true;
}

/** Records that money was returned. The business keeps the best plan it has still paid for. */
export async function markRefunded(db: Db, order: Order, actor: string): Promise<boolean> {
  const [changed] = await db.update(t.orders).set({ status: 'refunded' }).where(and(eq(t.orders.id, order.id), eq(t.orders.status, 'paid'))).returning({ id: t.orders.id });
  if (!changed) return false;
  const paid = await db.select({ item: t.orders.item }).from(t.orders).where(and(eq(t.orders.businessId, order.businessId), eq(t.orders.status, 'paid')));
  const plan = PLAN_IDS.findLast((p) => paid.some((o) => offer(o.item)?.grants === p)) ?? 'free';
  await db.batch([
    ...(offer(order.item)?.grants ? [db.update(t.businesses).set({ plan }).where(eq(t.businesses.id, order.businessId))] : []),
    ...(order.requestId ? [db.update(t.requests).set({ paidAt: null }).where(eq(t.requests.id, order.requestId))] : []),
    db.insert(t.auditLog).values({ id: newId('log'), businessId: order.businessId, actor, staff: true, action: 'order.refund', subject: orderName(order) }),
  ] as unknown as [Statement, ...Statement[]]);
  return true;
}

/** Starts a payment: by card if Stripe is set up, otherwise as a request for an invoice. */
export async function placeOrder(c: Ctx, order: { item: string; pence: number; requestId?: string; back: string }) {
  const db = c.get('db');
  const bid = c.get('business').id;
  const id = newId('ord');
  const card = features(c.env).cards;
  const session = card ? await createCheckout(c.env, { id, pence: order.pence, name: `${brand.name}: ${orderName(order)}`, email: c.get('user').email, back: order.back }) : null;
  await run(c, [
    db.insert(t.orders).values({ id, businessId: bid, item: order.item, requestId: order.requestId ?? null, pence: order.pence, method: card ? 'card' : 'invoice', stripeSession: session?.id ?? null, orderedBy: c.get('user').id }),
    audit(c, 'order.create', orderName(order)),
  ]);
  if (!card) c.executionCtx.waitUntil(tellStaff(c.env, db, 'An invoice is needed', `A customer has ordered ${orderName(order)} and asked for an invoice.`, '/app/staff/orders'));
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
    const [row] = await c.get('db').update(t.orders).set({ status: 'cancelled' }).where(and(eq(t.orders.id, c.req.param('id')), eq(t.orders.businessId, c.get('business').id), eq(t.orders.status, 'pending'), eq(t.orders.method, 'invoice'))).returning();
    if (!row) throw notFound('That order');
    await run(c, [audit(c, 'order.cancel', orderName(row))]);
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
    // Payment can arrive a moment before our own record is saved. An error makes Stripe try again shortly.
    if (!order) throw notFound('That order');
    if (session.amount_total !== order.pence || session.currency !== 'gbp') {
      console.error(JSON.stringify({ event: 'payment_mismatch', order: order.id }));
      throw new Problem(409, 'mismatch', 'The amount does not match the order.');
    }
    if (await markPaid(db, order, 'Stripe')) c.executionCtx.waitUntil(tellStaff(c.env, db, 'A payment was received', `${orderName(order)} has been paid for.`, '/app/staff/orders'));
  }
  return c.json({ received: true });
});
