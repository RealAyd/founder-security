import { Link, Navigate, useSearchParams } from 'react-router';
import { formatDay, plural, pounds } from '../../shared/dates.ts';
import { type Offer, OFFERS, PLAN_IDS, PLANS } from '../../shared/plans.ts';
import { InvoiceNote, type Order, PaidNote, PayButton, useOrders } from '../parts/orders.tsx';
import { Go, Page, Sect } from '../parts/page.tsx';
import { SettingsTabs } from '../parts/tabs.tsx';
import { useInside } from '../session.tsx';

const Includes = ({ offer }: { offer: Offer }) => <ul className="ticks">{offer.includes.map((x) => <li key={x}>{x}</li>)}</ul>;
/** Starting a card payment and closing the page leaves an order that was never finished. There is nothing to show for it. */
const unfinished = (o: Order) => o.method === 'card' && o.status === 'pending';
const said = (o: Order) => (o.status === 'paid' ? `Paid ${formatDay(o.paidAt, 'short')}` : o.status === 'refunded' ? 'Refunded' : o.status === 'cancelled' ? 'Cancelled' : 'Waiting for payment');

export function Billing() {
  const { ws, can } = useInside();
  const [params] = useSearchParams();
  const orders = useOrders().data?.filter((o) => !unfinished(o)) ?? [];
  if (!can.manage) return <Navigate to="/app/settings" replace />;
  const { plan } = ws.business;
  const mine: Offer = plan === 'free' ? OFFERS.check : OFFERS[plan];
  const chosen = params.get('choose');
  const more = [OFFERS.essentials, OFFERS.secure].filter((o) => PLAN_IDS.indexOf(o.grants) > PLAN_IDS.indexOf(plan)).sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen));
  return (
    <Page title="Billing" tabs={<SettingsTabs />} intro={<p>You pay once for each of these. Nothing renews by itself, and we never see your card details.</p>}>
      <PaidNote />
      <Sect title="What you have now">
        <h3>{mine.name}</h3>
        <Includes offer={mine} />
        {plan === 'free' && <p className="quiet">You’ve used {ws.assets.length} of {plural(PLANS.free.assets, 'account')} and {ws.people.filter((p) => p.status !== 'left').length} of {plural(PLANS.free.people, 'person', 'people')}.</p>}
      </Sect>
      {more.map((o) => {
        const invoice = orders.find((x) => x.item === o.id && x.status === 'pending');
        return (
          <Sect key={o.id} title={o.name} note={`${o.price}, paid once`}>
            <p>{o.summary}</p>
            <Includes offer={o} />
            {o.id === 'secure' && plan === 'essentials' && <p className="quiet">This is the full price. What you paid for {OFFERS.essentials.name} isn’t taken off it.</p>}
            {invoice ? <InvoiceNote order={invoice} /> : can.own ? (
              <div className="stack">
                <PayButton path="/orders" body={{ item: o.id }} />
                <p className="quiet">You’ll be agreeing to our <a href="/terms">terms</a>. If you change your mind within 14 days we’ll refund you{o.id === 'secure' ? ', less a fair amount if we’ve already held your session' : ''}.</p>
              </div>
            ) : <p className="quiet">Only an owner can buy this.</p>}
          </Sect>
        );
      })}
      <Sect title={OFFERS.review.name} note={OFFERS.review.price}>
        <p>{OFFERS.review.summary} We agree what we’ll look at and the exact price before you pay anything.</p>
        <div className="row"><Go small look="plain" to="/app/help/new?kind=review">Ask for a price</Go></div>
      </Sect>
      <Sect title="Orders">
        {orders.length ? (
          <table className="cells">
            <thead><tr><th scope="col">What</th><th scope="col">Ordered</th><th scope="col">Price</th><th scope="col">Payment</th></tr></thead>
            <tbody>{orders.map((o) => (
              <tr key={o.id}><th scope="row">{o.requestId ? <Link to={`/app/help/${o.requestId}`}>{o.name}</Link> : o.name}</th><td data-label="Ordered">{formatDay(o.createdAt, 'short')}</td><td data-label="Price">{pounds(o.pence)}</td><td data-label="Payment">{said(o)}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="quiet">You haven’t bought anything yet.</p>}
      </Sect>
      <Sect title="Not open yet">
        <p>{OFFERS.continuous.name}, {OFFERS.continuous.price} {OFFERS.continuous.cadence}: {OFFERS.continuous.summary.charAt(0).toLowerCase()}{OFFERS.continuous.summary.slice(1)} <a href="/contact?about=waitlist">Join the waiting list</a> and we’ll write when it opens.</p>
      </Sect>
    </Page>
  );
}
