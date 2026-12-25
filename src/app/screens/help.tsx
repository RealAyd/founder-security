import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { formatDay, plural, pounds } from '../../shared/dates.ts';
import { messageInput, REQUEST_KINDS, REQUEST_STATUS, requestInput, SCOPE_COVERS, SCOPES, type ServiceRequest } from '../../shared/model.ts';
import { OFFERS } from '../../shared/plans.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import type { Tone } from '../../ui/tones.ts';
import { ApiError } from '../api.ts';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, CheckField, ChecksField, ChoiceField, type Form, FormBox, optionsOf, SelectField, TextField, useForm } from '../parts/form.tsx';
import { InvoiceNote, PaidNote, PayButton, useOrders } from '../parts/orders.tsx';
import { Empty, Facts, Go, NotThere, Page, Sect, Typed } from '../parts/page.tsx';
import { nameOf, When } from '../parts/records.tsx';
import { HelpTabs } from '../parts/tabs.tsx';
import { Talk } from '../parts/talk.tsx';
import { useInside } from '../session.tsx';
import { FindingsTable } from './findings.tsx';

type Kind = ServiceRequest['kind'];
const KINDS = Object.keys(REQUEST_KINDS) as Kind[];
const ABOUT: Record<Kind, [about: string, price: string]> = {
  review: ['A named person examines your application, shows you what they found with evidence, and checks again after you’ve fixed it.', `${OFFERS.review.price}, quoted for your application`],
  setup: ['We go through your most important accounts with you. You stay at the keyboard throughout.', `Part of ${OFFERS.secure.name}, ${OFFERS.secure.price} once`],
  vault: ['We sit with you while you move passwords and keys into a password manager you control. You do the typing, and we never see one.', 'Quoted separately'],
  handover: ['We help you take back control of your accounts when a co-founder, developer or agency leaves.', 'Quoted separately'],
  other: ['Tell us what’s worrying you and we’ll say whether we can help.', ''],
};

/** Once work has started on an unpaid invoice, the invoice is still shown, but the work isn't waiting for it. */
const awaitsPayment = (r: ServiceRequest) => r.status === 'authorised' && Boolean(r.quotePence) && !r.paidAt;
/** What a request is waiting for. Orange means it's waiting for the customer. */
function state(r: ServiceRequest): [Tone, string] {
  if (r.status === 'quoted') return ['improve', REQUEST_STATUS.quoted];
  if (awaitsPayment(r)) return ['improve', 'Waiting for payment'];
  return [r.status === 'delivered' ? 'good' : r.status === 'closed' ? 'not_asked' : 'unverified', REQUEST_STATUS[r.status]];
}

export function Help() {
  const { ws, can } = useInside();
  return (
    <Page title="Professional help" tabs={<HelpTabs />}
      intro={<p>Some things need a person. Tell us what you’re worried about, and we’ll agree what we’ll do, who’ll do it and what it costs in writing. Nothing starts until you approve it.</p>}
      actions={can.manage && ws.requests.length > 0 && <Go to="/app/help/new">Ask for help</Go>}>
      {ws.requests.length > 0 && (
        <Sect title="Your requests">
          <ul className="lines">{ws.requests.map((r) => {
            const [tone, words] = state(r);
            return <li key={r.id}><span><Link to={`/app/help/${r.id}`}>{REQUEST_KINDS[r.kind]}</Link><span className="under">{[nameOf(r.projectId, ws.projects), `Asked on ${formatDay(r.createdAt, 'short')}`].filter(Boolean).join('. ')}</span></span><StatusLabel tone={tone}>{words}</StatusLabel></li>;
          })}</ul>
        </Sect>
      )}
      <Sect title="What we can do" note="We never ask for a password, and we only ever touch what you’ve agreed to in writing.">
        <ul className="tasks">{KINDS.map((k) => (
          <li key={k}>
            <h3>{REQUEST_KINDS[k]}</h3><p>{ABOUT[k][0]}</p>
            {ABOUT[k][1] && <p className="quiet">{ABOUT[k][1]}</p>}
            {can.manage && <div className="row"><Go look="plain" small to={`/app/help/new?kind=${k}`}>{k === 'other' ? 'Ask us' : 'Ask about this'}</Go></div>}
          </li>
        ))}</ul>
      </Sect>
    </Page>
  );
}

/* ---------- Asking ---------- */

export function NewRequest() {
  const { ws, change } = useInside();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const kind = KINDS.find((k) => k === params.get('kind')) ?? 'review';
  const form = useForm(requestInput, { kind, projectId: ws.projects.length === 1 ? ws.projects[0]!.id : null, scopes: [], details: '', timing: '' }, async (v) => {
    void navigate(`/app/help/${await change('POST', '/requests', v.kind === 'review' ? v : { ...v, scopes: [] })}`);
  }, 'Request sent');
  const chosen = form.values.kind;
  return (
    <Page title="Ask for help" back={{ to: '/app/help', label: 'Professional help' }} intro={<p>This doesn’t commit you to anything. We’ll reply here with any questions, then send you a scope and a price to approve.</p>}>
      <FormBox form={form} button="Send request" cancel={() => void navigate('/app/help')}>
        <ChoiceField form={form} name="kind" label="What do you need?" options={KINDS.map((k) => [k, REQUEST_KINDS[k], ABOUT[k][1]] as const)} />
        {chosen === 'setup' && ws.business.plan !== 'secure' && <p className="note">A guided session comes with {OFFERS.secure.name}, {OFFERS.secure.price} once. <Link to="/app/settings/billing?choose=secure">See what’s included</Link>, or carry on here to ask a question first.</p>}
        {ws.projects.length > 0 && <SelectField form={form} name="projectId" label="Which project is it about?" empty="The whole business" options={ws.projects.map((p) => [p.id, p.name] as const)} />}
        {chosen === 'review' && <ChecksField form={form} name="scopes" label="What should we look at?" hint="Tick what worries you most. We’ll suggest anything else worth including, and you decide." options={optionsOf(SCOPES).map(([k, label]) => [k, label, SCOPE_COVERS[k as keyof typeof SCOPES]] as const)} columns />}
        <AreaField form={form} name="details" rows={5} label={chosen === 'review' ? 'Tell us about the application' : 'What’s going on?'} hint={`${chosen === 'review' ? 'What it does, what it was built with and roughly how many people use it.' : 'A few sentences is plenty.'} Never include a password, key or code. If we need access, we’ll agree a safe way to do it.`} />
        <TextField form={form} name="timing" label="When do you need it?" hint="Optional. For example, “before we launch in February”." />
      </FormBox>
    </Page>
  );
}

/* ---------- One request ---------- */

const NEXT: Record<ServiceRequest['status'], string> = {
  requested: 'We’ve got your request. Someone will read it and reply here, and you’ll get an email when they do.',
  scoping: 'We’re agreeing exactly what we will and won’t look at. If we’ve asked you anything below, your answer is the next step.',
  quoted: 'Your scope and price are ready to read. Nothing starts until you approve them.',
  authorised: 'You’ve approved the work. We’ll tell you here when it starts.',
  active: 'The work is under way. Findings appear here once a second person on our side has checked them.',
  delivered: 'The work is finished. Read through it, and ask us about anything that isn’t clear.',
  closed: 'This request is closed. Everything in it stays here for your records.',
};

export function OneRequest() {
  const { ws, can, change } = useInside();
  const { id } = useParams();
  const r = ws.requests.find((x) => x.id === id);
  if (!r) return <NotThere what="That request" back="/app/help" />;
  const [tone, words] = state(r);
  const findings = ws.findings.filter((f) => f.requestId === r.id);
  const agreed = r.authorisedAt !== null;
  return (
    <Page title={REQUEST_KINDS[r.kind]} back={{ to: '/app/help', label: 'Professional help' }} status={<StatusLabel tone={tone}>{words}</StatusLabel>} intro={<p>{awaitsPayment(r) ? 'You’ve approved the work. It starts once we’ve received your payment, or your request for an invoice.' : NEXT[r.status]}</p>}>
      <PaidNote />
      {r.status === 'quoted' && <Sect title="Scope and price" note="Read all of it. This is what you’re agreeing to, and what we’ll be held to."><Quote request={r} /></Sect>}
      {agreed && Boolean(r.quotePence) && !r.paidAt && <Payment request={r} />}
      {(findings.length > 0 || r.status === 'active' || r.status === 'delivered') && r.kind === 'review' && (
        <Sect title="Findings" note={findings.length > 0 && 'Each one has the evidence, what it means and what to do about it.'}>
          {findings.length ? <FindingsTable findings={findings} /> : <p className="quiet">{r.status === 'active' ? 'Nothing to show yet.' : 'No findings were reported. That covers only what’s in the scope below, on the day it was looked at.'}</p>}
        </Sect>
      )}
      {agreed && <Sect title="What you agreed"><Terms request={r} /></Sect>}
      <Messages request={r} />
      <Sect title="What you asked for">
        <Facts items={[
          ws.projects.length > 0 && ['Project', nameOf(r.projectId, ws.projects, 'The whole business')],
          r.scopes.length > 0 && ['To look at', r.scopes.map((s) => SCOPES[s]).join(', ')],
          ['Details', <Typed key="d" text={r.details} />],
          r.timing !== '' && ['When', r.timing],
          ['Asked on', formatDay(r.createdAt)],
        ]} />
        {can.manage && ['requested', 'scoping', 'quoted'].includes(r.status) && <div className="row"><AskFirst label="Withdraw this request" title="Withdraw this request?" confirm="Withdraw it" done="Request withdrawn" work={() => change('POST', `/requests/${r.id}/withdraw`)}><p>We’ll stop work on the quote. You won’t owe anything, and you can ask again whenever you like.</p></AskFirst></div>}
      </Sect>
    </Page>
  );
}

const price = (r: ServiceRequest) => (r.quotePence ? pounds(r.quotePence) : 'No charge');
const Terms = ({ request: r }: { request: ServiceRequest }) => (
  <>
    <Typed text={r.scopeText} />
    <Facts items={[['Who will do it', <>{r.reviewer}. <a href="/team">About our team</a></>], ['Price', price(r)], r.authorisedAt !== null && ['Approved', <When key="a" at={r.authorisedAt} />], r.paidAt !== null && ['Paid', <When key="p" at={r.paidAt} />]]} />
  </>
);

const approveInput = z.object({ permission: z.boolean().refine((v) => v, 'Tick this if it’s true. If it isn’t, get permission from whoever owns the system first.') });
function Quote({ request: r }: { request: ServiceRequest }) {
  const { can, change, ws } = useInside();
  const client = useQueryClient();
  const form = useForm(approveInput, { permission: false }, async () => {
    try {
      await change('POST', `/requests/${r.id}/authorise`, { scopeText: r.scopeText, quotePence: r.quotePence, permission: true });
    } catch (error) {
      // If we changed the quote while this page was open, put the new one on screen so it can be read.
      if (error instanceof ApiError && (error.code === 'changed' || error.code === 'not_ready')) void client.invalidateQueries({ queryKey: ['workspace', ws.business.id] });
      throw error;
    }
  }, 'Approved');
  return (
    <>
      <Terms request={r} />
      {can.own ? (
        <FormBox form={form} button={r.quotePence ? `Approve this work for ${price(r)}` : 'Approve this work'}>
          <CheckField form={form} name="permission" label="I own the systems described above, or I have permission from the people who do, to have them examined." hint="Testing somebody else’s system without permission can be a crime, so we have to ask." />
        </FormBox>
      ) : <p className="note">Only an owner of {ws.business.name} can approve this. They’ll find it on their action plan.</p>}
      <p className="quiet">Want something changed? Say so in a message below and we’ll send a new version.</p>
    </>
  );
}

/** We ask for payment before we start, and not again. After that, all that can still be owed is an invoice they've asked for. */
function Payment({ request: r }: { request: ServiceRequest }) {
  const { can, me } = useInside();
  const orders = useOrders();
  const invoice = orders.data?.find((o) => o.requestId === r.id && o.status === 'pending' && o.method === 'invoice');
  if (invoice) return <Sect title="Payment"><InvoiceNote order={invoice} /></Sect>;
  return awaitsPayment(r) && (
    <Sect title="Payment">
      <p><strong>{price(r)}</strong>, paid once. {me.features.cards ? 'You’ll pay on Stripe’s own page, so we never see your card number.' : 'We’ll send an invoice to your email address.'}</p>
      {can.own ? <div className="row"><PayButton path={`/requests/${r.id}/pay`} /></div> : <p className="quiet">An owner of the business can pay for this.</p>}
    </Sect>
  );
}

function Messages({ request: r }: { request: ServiceRequest }) {
  const { can, change } = useInside();
  const form: Form<z.input<typeof messageInput>> = useForm(messageInput, { body: '' }, async (v) => { await change('POST', `/requests/${r.id}/messages`, v); form.set('body', ''); }, 'Message sent');
  if (r.status === 'closed' && !r.messages.length) return null;
  return (
    <Sect title="Messages" note={r.messages.length > 0 && plural(r.messages.length, 'message')}>
      <Talk messages={r.messages} />
      {can.manage && r.status !== 'closed' && (
        <FormBox form={form} button="Send"><AreaField form={form} name="body" label={r.messages.length ? 'Reply' : 'Send us a message'} hint="Never include a password, key or code. We’ll never ask for one." /></FormBox>
      )}
      {!r.messages.length && !can.manage && <Empty title="No messages yet" />}
    </Sect>
  );
}
