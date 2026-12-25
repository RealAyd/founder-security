import { useState } from 'react';
import { formatDay, plural, pounds } from '../../shared/dates.ts';
import { ENQUIRY_KINDS, type EnquiryKind } from '../../shared/model.ts';
import { ActButton } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import type { Order } from '../parts/orders.tsx';
import { Empty, Page, Sect, Typed } from '../parts/page.tsx';
import { When } from '../parts/records.tsx';
import { Load, useDesk } from './frame.tsx';

/* ---------- What people have asked from the website ---------- */

type Enquiry = { id: string; kind: EnquiryKind; name: string; email: string; company: string; message: string; timing: string; status: 'new' | 'replied' | 'closed'; createdAt: string };
const GROUPS = [['new', 'New'], ['replied', 'Replied'], ['closed', 'Closed']] as const;

export function Enquiries() {
  const [kind, setKind] = useState('');
  return (
    <Page title="Enquiries" intro={<p>Messages from the contact page. They’re deleted after 12 months.</p>}>
      <Load<{ enquiries: Enquiry[] }> path="/enquiries">{({ enquiries }) => {
        if (!enquiries.length) return <Empty title="No enquiries yet">When somebody uses the contact page, what they’ve written appears here.</Empty>;
        const shown = enquiries.filter((e) => !kind || e.kind === kind);
        return (
          <>
            <div className="field"><label htmlFor="kind">Show</label><select id="kind" className="select" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Everything</option>{Object.entries(ENQUIRY_KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></div>
            {!shown.length && <Empty title="None of those" />}
            {GROUPS.map(([status, title]) => { const list = shown.filter((e) => e.status === status); return list.length > 0 && <Sect key={status} title={title} note={plural(list.length, 'enquiry', 'enquiries')}><ul className="tasks">{list.map((e) => <OneEnquiry key={e.id} enquiry={e} />)}</ul></Sect>; })}
          </>
        );
      }}</Load>
    </Page>
  );
}

function OneEnquiry({ enquiry: e }: { enquiry: Enquiry }) {
  const { change } = useDesk();
  const move = (status: Enquiry['status']) => () => change('PATCH', `/enquiries/${e.id}`, { status });
  return (
    <li>
      <h3>{e.name}{e.company && `, ${e.company}`}</h3>
      <p className="quiet">{ENQUIRY_KINDS[e.kind]}, <When at={e.createdAt} />{e.timing && `. When: ${e.timing}`}</p>
      {e.message && <Typed text={e.message} />}
      <div className="row">
        <a href={`mailto:${encodeURIComponent(e.email)}`}>{e.email}</a>
        {e.status === 'new' && <ActButton small look="plain" work={move('replied')} done="Marked as replied">I’ve replied</ActButton>}
        {e.status === 'closed' ? <ActButton look="link" work={move('replied')} done="Reopened">Reopen</ActButton> : <ActButton look="link" work={move('closed')} done="Closed">Close</ActButton>}
        <AskFirst label={<>Delete<span className="sr"> the enquiry from {e.name}</span></>} title="Delete this enquiry?" confirm="Delete it" done="Deleted" work={() => change('DELETE', `/enquiries/${e.id}`)}><p>Do this if they’ve asked us to forget them, or if it’s junk.</p></AskFirst>
      </div>
    </li>
  );
}

/* ---------- Orders ---------- */

type StaffOrder = Pick<Order, 'id' | 'name' | 'pence' | 'method' | 'status' | 'createdAt' | 'paidAt'> & { business: string; contact: string | null };

export function StaffOrders() {
  return (
    <Page title="Orders" intro={<p>Card payments confirm themselves. Invoices need somebody to send them, and to record the money when it arrives.</p>}>
      <Load<{ orders: StaffOrder[] }> path="/orders">{({ orders }) => {
        const owed = orders.filter((o) => o.method === 'invoice' && o.status === 'pending');
        const paid = orders.filter((o) => o.status === 'paid');
        const over = orders.filter((o) => o.status === 'cancelled' || o.status === 'refunded');
        if (!orders.length) return <Empty title="No orders yet" />;
        return (
          <>
            {owed.length > 0 && <Sect wide title="Invoices to send or chase"><OrderTable orders={owed} /></Sect>}
            {paid.length > 0 && <Sect wide title="Paid"><OrderTable orders={paid} /></Sect>}
            {over.length > 0 && <Sect wide title="Cancelled and refunded"><OrderTable orders={over} /></Sect>}
            {orders.some((o) => o.method === 'card' && o.status === 'pending') && <p className="quiet">Card payments that were started and never finished aren’t shown.</p>}
          </>
        );
      }}</Load>
    </Page>
  );
}

function OrderTable({ orders }: { orders: StaffOrder[] }) {
  const { can, change } = useDesk();
  return (
    <table className="cells">
      <thead><tr><th scope="col">Customer</th><th scope="col">What</th><th scope="col">Price</th><th scope="col">Payment</th></tr></thead>
      <tbody>{orders.map((o) => (
        <tr key={o.id}>
          <th scope="row">{o.business}<span className="under">{o.contact ?? 'Account deleted'}</span></th>
          <td data-label="What"><span>{o.name}<span className="under">Ordered {formatDay(o.createdAt, 'short')}</span></span></td>
          <td data-label="Price">{pounds(o.pence)}</td>
          <td data-label="Payment">
            <span>
              {o.status === 'paid' ? `Paid ${formatDay(o.paidAt, 'short')} by ${o.method === 'card' ? 'card' : 'invoice'}` : o.status === 'pending' ? (
                <AskFirst safe label={<>Record the payment<span className="sr"> from {o.business}</span></>} title={`Has ${o.business} paid ${pounds(o.pence)}?`} confirm="Yes, it’s arrived" done="Payment recorded" work={() => change('POST', `/orders/${o.id}/paid`)}><p>Check that the money is in the bank first. This opens up what they bought straight away.</p></AskFirst>
              ) : o.status === 'refunded' ? 'Refunded' : 'Cancelled'}
              {o.status === 'paid' && can.admin && <span className="under"><AskFirst label={<>Record a refund<span className="sr"> to {o.business}</span></>} title={`Have you refunded ${o.business}?`} confirm="Yes, it’s been refunded" done="Refund recorded" work={() => change('POST', `/orders/${o.id}/refunded`)}><p>This doesn’t send any money. Refund them first, {o.method === 'card' ? 'in Stripe' : 'from the bank'}, and then record it here. They’ll go back to the best plan they’ve still paid for, and any of this work that we haven’t started is closed.</p></AskFirst></span>}
            </span>
          </td>
        </tr>
      ))}</tbody>
    </table>
  );
}
