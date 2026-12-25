import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router';
import { dayOf, formatDay, plural, pounds } from '../../shared/dates.ts';
import { REQUEST_KINDS, type Role, ROLES, type ServiceRequest, type Workspace } from '../../shared/model.ts';
import { OFFERS, type PlanId } from '../../shared/plans.ts';
import { buildReport, type ReportId, REPORTS } from '../../shared/reports.ts';
import { websiteReport } from '../../shared/watch/report.ts';
import { lastLooked } from '../../shared/watch/results.ts';
import { needsDoing } from '../../shared/watch/types.ts';
import { ReportView } from '../../ui/report.tsx';
import { asProblem, get } from '../api.ts';
import { Button } from '../parts/act.tsx';
import type { Order } from '../parts/orders.tsx';
import { CantLoad, Empty, Facts, Go, Loading, Page, Sect } from '../parts/page.tsx';
import { When } from '../parts/records.tsx';
import { Load } from './frame.tsx';
import { REQUEST_STEP } from './words.ts';

type Customer = { id: string; name: string; plan: PlanId; createdAt: string };
const planName = (plan: PlanId) => (plan === 'free' ? 'Free' : OFFERS[plan].name);

export function Customers() {
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState('');
  const search = (e: FormEvent) => { e.preventDefault(); setAsked(typed.trim()); };
  return (
    <Page title="Customers" intro={<p>Who they are and what they’ve bought. What they’ve recorded about their own accounts isn’t here, and we can’t see it without their permission.</p>}>
      <form className="form" role="search" onSubmit={search}>
        <div className="field"><label htmlFor="q">Find a customer</label><p className="hint" id="q-hint">Part of the business name, or somebody’s whole email address.</p><input id="q" className="input" type="search" value={typed} maxLength={80} aria-describedby="q-hint" onChange={(e) => setTyped(e.target.value)} /></div>
        <div className="row"><Button submit>Search</Button></div>
      </form>
      <Load<{ customers: Customer[] }> key={asked} path={`/customers?q=${encodeURIComponent(asked)}`}>{({ customers }) => (customers.length ? (
        <Sect wide title={asked ? `${plural(customers.length, 'match', 'matches')} for “${asked}”` : 'Newest first'} note={customers.length === 100 && 'The first 100. Search to find others.'}>
          <table className="cells">
            <thead><tr><th scope="col">Business</th><th scope="col">Plan</th><th scope="col">Since</th></tr></thead>
            <tbody>{customers.map((b) => <tr key={b.id}><th scope="row"><Link to={`/app/staff/customers/${b.id}`}>{b.name}</Link></th><td data-label="Plan">{planName(b.plan)}</td><td data-label="Since">{formatDay(b.createdAt, 'short')}</td></tr>)}</tbody>
          </table>
        </Sect>
      ) : <Empty title={asked ? 'Nobody matches that' : 'No customers yet'}>{asked ? 'Check the spelling. An email address has to be complete.' : 'Businesses appear here once they’ve signed up.'}</Empty>)}</Load>
    </Page>
  );
}

type Known = {
  business: Customer;
  members: { name: string; email: string; role: Role }[];
  requests: Pick<ServiceRequest, 'id' | 'kind' | 'status' | 'createdAt'>[];
  orders: Pick<Order, 'id' | 'name' | 'pence' | 'status' | 'createdAt'>[];
  grant: { expiresAt: string; reason: string } | null;
};
const PAID: Record<Order['status'], string> = { pending: 'Not paid yet', paid: 'Paid', cancelled: 'Cancelled', refunded: 'Refunded' };

export function OneCustomer() {
  const { id = '' } = useParams();
  return (
    <Load<Known> key={id} path={`/customers/${id}`}>{({ business: b, members, requests, orders, grant }) => (
      <Page title={b.name} own back={{ to: '/app/staff/customers', label: 'Customers' }}>
        <Sect title="About them"><Facts items={[['Plan', planName(b.plan)], ['Customer since', formatDay(b.createdAt)]]} /></Sect>
        <Sect title="Who to talk to" note="Owners and administrators. Only an owner can approve work, pay or let us look.">
          <ul className="lines">{members.map((m) => <li key={m.email}><span><strong>{m.name || m.email}</strong><span className="under">{m.email}</span></span><span>{ROLES[m.role].label}</span></li>)}</ul>
        </Sect>
        <Sect title="Requests">
          {requests.length ? <ul className="lines">{requests.map((r) => <li key={r.id}><span><Link to={`/app/staff/requests/${r.id}`}>{REQUEST_KINDS[r.kind]}</Link><span className="under">Asked on {formatDay(r.createdAt, 'short')}</span></span><span>{REQUEST_STEP[r.status]}</span></li>)}</ul> : <p className="quiet">None.</p>}
        </Sect>
        <Sect title="Orders">
          {orders.length ? <ul className="lines">{orders.map((o) => <li key={o.id}><span>{o.name}<span className="under">{pounds(o.pence)}, ordered on {formatDay(o.createdAt, 'short')}</span></span><span>{PAID[o.status]}</span></li>)}</ul> : <p className="quiet">None.</p>}
        </Sect>
        <Sect title="Their records">
          {grant ? (
            <>
              <p>They’ve let us look until <When at={grant.expiresAt} />{grant.reason ? <>, about this: “{grant.reason}”</> : '.'}</p>
              <p className="quiet">Opening them is written in the customer’s own record, with your name. Only do it if you need to.</p>
              <div className="row"><Go small look="plain" to={`/app/staff/customers/${b.id}/records`}>Open their records</Go></div>
            </>
          ) : <p>We can’t see them. If you need to, ask an owner to allow it in their settings, under Privacy and data. Never ask somebody to send you a screenshot with a key or password in it.</p>}
        </Sect>
      </Page>
    )}</Load>
  );
}

const SHOWN = ['ownership', 'action-plan', 'recovery', 'handover', 'progress'] as const satisfies ReportId[];

/** With the customer's permission. Each look is written in their record, so this loads once, when somebody asks for it, and never by itself. */
export function Records() {
  const { id = '' } = useParams();
  const [which, setWhich] = useState<ReportId | 'websites'>('ownership');
  const { data, error, refetch } = useQuery({
    queryKey: ['records', id], queryFn: () => get<{ workspace: Workspace; until: string }>(`/staff/customers/${id}/workspace`),
    staleTime: Infinity, gcTime: 0, retry: false, refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const back = { to: `/app/staff/customers/${id}`, label: 'The customer' };
  if (error && !data) return asProblem(error).code === 'no_permission' ? <Page title="We can’t look at this" back={back}><Empty title="No permission">{error.message}</Empty></Page> : <CantLoad error={error} retry={refetch} />;
  if (!data) return <Loading />;
  const { workspace: ws, until } = data;
  const today = dayOf();
  return (
    <Page title={ws.business.name} own back={back}>
      <p className="note is-warning"><strong>You’re reading this with the customer’s permission, until <When at={until} />.</strong> You can’t change anything. Don’t copy it anywhere, and close it when you’ve finished.</p>
      <div className="field"><label htmlFor="which">Show</label><select id="which" className="select" value={which} onChange={(e) => setWhich(e.target.value as typeof which)}>{SHOWN.map((r) => <option key={r} value={r}>{REPORTS[r].title}</option>)}{ws.websites.length > 0 && <option value="websites">What we found on their websites</option>}</select></div>
      {which === 'websites'
        ? ws.websites.map((w) => <ReportView key={w.id} report={websiteReport({ ...w, problems: ws.problems.filter((p) => p.websiteId === w.id && needsDoing(p)) }, dayOf(lastLooked(w) ?? w.createdAt))} headingLevel="h2" />)
        : <ReportView report={buildReport(which, ws, today, today.slice(0, 7))} headingLevel="h2" />}
    </Page>
  );
}
