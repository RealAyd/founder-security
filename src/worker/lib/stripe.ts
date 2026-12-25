import type { AppEnv } from '../env.ts';
import { hmac, sameText } from './crypto.ts';
import { Problem } from './http.ts';

/** Pinned, so a change of default in the Stripe dashboard cannot change how this behaves. */
const API_VERSION = '2026-12-16.endive';

/** Creates a payment page hosted by Stripe. Card details never pass through our servers. */
export async function createCheckout(env: AppEnv, order: { id: string; pence: number; name: string; email: string; back: string }): Promise<{ id: string; url: string }> {
  const form = new URLSearchParams({
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'gbp',
    'line_items[0][price_data][unit_amount]': String(order.pence),
    'line_items[0][price_data][product_data][name]': order.name,
    client_reference_id: order.id,
    'metadata[order_id]': order.id,
    'payment_intent_data[metadata][order_id]': order.id,
    customer_email: order.email,
    success_url: `${env.APP_ORIGIN}${order.back}?paid=${order.id}`,
    cancel_url: `${env.APP_ORIGIN}${order.back}`,
  });
  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': API_VERSION, 'idempotency-key': order.id },
    body: form, signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'stripe_failed', status: res.status, request: res.headers.get('request-id') }));
    throw new Problem(503, 'payment_unavailable', 'The payment page could not be opened. You have not been charged. Try again in a few minutes.');
  }
  const session = await res.json<{ id: string; url: string | null }>();
  if (!session.url?.startsWith('https://')) throw new Problem(503, 'payment_unavailable', 'The payment page could not be opened. You have not been charged.');
  return { id: session.id, url: session.url };
}

/** `created` is in seconds. */
export type StripeEvent = { id: string; type: string; created: number; data: { object: { id: string; client_reference_id?: string | null; payment_status?: string; amount_total?: number | null; currency?: string | null } } };

/** Checks that a message really came from Stripe, and recently, before anything in it is believed. */
export async function readStripeEvent(secret: string, header: string | undefined, payload: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<StripeEvent | null> {
  const parts = (header ?? '').split(',').map((p) => p.trim().split('=') as [string, string | undefined]);
  const time = Number(parts.find(([k]) => k === 't')?.[1]);
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v ?? '');
  if (!Number.isInteger(time) || Math.abs(nowSeconds - time) > 300 || !signatures.length) return null;
  const expected = await hmac(secret, `${time}.${payload}`);
  if (!signatures.some((s) => sameText(s, expected))) return null;
  try {
    return JSON.parse(payload) as StripeEvent;
  } catch {
    return null;
  }
}
