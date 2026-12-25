import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { formatDay, pounds } from '../../shared/dates.ts';
import { api, get, post } from '../api.ts';
import { useInside } from '../session.tsx';
import { Button, Problem, useAct } from './act.tsx';
import { AskFirst } from './dialog.tsx';

export type Order = { id: string; item: string; name: string; requestId: string | null; pence: number; method: 'card' | 'invoice'; status: 'pending' | 'paid' | 'cancelled' | 'refunded'; createdAt: string; paidAt: string | null };

/** `watch` is an order we are waiting to hear about. It is looked up again every two seconds for a minute. */
export function useOrders(watch?: string | null) {
  const { ws, can } = useInside();
  return useQuery({
    queryKey: ['orders', ws.business.id], enabled: can.manage,
    queryFn: async () => (await get<{ orders: Order[] }>(`/b/${ws.business.id}/orders`)).orders,
    refetchInterval: (q) => (watch && q.state.dataUpdateCount < 30 && q.state.data?.some((o) => o.id === watch && o.status === 'pending') ? 2000 : false),
  });
}

/** Shown when somebody comes back from the card payment page. The payment itself is confirmed to our server, never by this page's address. */
export function PaidNote() {
  const [params] = useSearchParams();
  const id = params.get('paid');
  const orders = useOrders(id);
  const client = useQueryClient();
  const status = orders.data?.find((o) => o.id === id)?.status;
  useEffect(() => { if (status === 'paid') { void client.invalidateQueries({ queryKey: ['workspace'] }); void client.invalidateQueries({ queryKey: ['me'] }); } }, [status, client]);
  if (!id || !status) return null;
  if (status === 'paid') return <p className="note is-good" role="status">We’ve received your payment. Thank you.</p>;
  return status === 'pending' ? <p className="note" role="status">Thank you. We’re waiting for the bank to confirm your payment. It usually takes a few seconds, and you don’t need to pay again. If this is still here in an hour, contact us.</p> : null;
}

/** Pays by card when that is switched on, and asks for an invoice when it isn't. */
export function PayButton({ path, body, label }: { path: string; body?: unknown; label?: string }) {
  const { ws, me } = useInside();
  const client = useQueryClient();
  const { act, busy, problem } = useAct();
  const go = () => act(async () => {
    const { url } = await post<{ orderId: string; url: string | null }>(`/b/${ws.business.id}${path}`, body ?? {});
    if (url) { location.assign(url); await new Promise(() => {}); }
    await client.invalidateQueries({ queryKey: ['orders', ws.business.id] });
  }, 'Invoice requested');
  return <><Button busy={busy} onClick={() => void go()}>{label ?? (me.features.cards ? 'Pay by card' : 'Ask for an invoice')}</Button><Problem error={problem} /></>;
}

export function InvoiceNote({ order }: { order: Order }) {
  const { ws, can } = useInside();
  const client = useQueryClient();
  const work = ws.requests.find((r) => r.id === order.requestId);
  const started = work !== undefined && work.status !== 'authorised';
  return (
    <div className="note stack">
      <p><strong>You asked for an invoice for {pounds(order.pence)} on {formatDay(order.createdAt)}.</strong> We’ll send it by email, and record your payment here when it arrives.</p>
      <p>If you ever get an email changing the bank details, ask us here before you pay. That’s a common trick.</p>
      {started ? <p>We’ve already started this work, so if you need to cancel it, send us a message.</p> : can.own && <AskFirst label="Cancel this order" title="Cancel this order?" confirm="Cancel the order" done="Order cancelled" work={async () => { await api('POST', `/b/${ws.business.id}/orders/${order.id}/cancel`, {}); await client.invalidateQueries({ queryKey: ['orders', ws.business.id] }); }}><p>You won’t owe anything. You can order again whenever you like.</p></AskFirst>}
    </div>
  );
}
