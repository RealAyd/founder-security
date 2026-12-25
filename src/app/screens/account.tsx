import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { CATEGORIES, CATEGORY_IDS } from '../../shared/catalogue/categories.ts';
import { type Service, serviceById } from '../../shared/catalogue/services.ts';
import { formatDay } from '../../shared/dates.ts';
import { type Asset, CREDENTIAL_ACTIONS, CRITICALITY, evidenceInput, OWNERS, RECOVERY, STORAGE, TWO_STEP, VERIFICATION } from '../../shared/model.ts';
import { approversFor } from '../../shared/overview.ts';
import { assetStanding, credentialDone, holder, isOpen, openTasks } from '../../shared/tasks.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { RECOVERY_TONE, standingTone, TWO_STEP_TONE } from '../../ui/tones.ts';
import { AccessButtons, AccessForm, until } from '../parts/access.tsx';
import { ActButton } from '../parts/act.tsx';
import { AssetFields, assetForm, saveAsset } from '../parts/asset-form.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, FormBox, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Away, Facts, Go, NotThere, Page, Sect, Typed } from '../parts/page.tsx';
import { assigneeOptions, bodyOf, DialogButton, nameOf, When } from '../parts/records.tsx';
import { TaskLines } from '../parts/task.tsx';
import { useInside } from '../session.tsx';

const REGISTER = { to: '/app/accounts', label: 'Accounts and services' };

/** The provider's own instructions, never ours: their screens change, and theirs are the ones that get updated. */
function OfficialHelp({ service }: { service: Service }) {
  const links = [
    [service.secure, 'Turn on two-step sign-in'], [service.recovery, 'Get back in after losing a phone'],
    [service.people, 'See and remove people'], [service.transfer, 'Move the account to someone else'],
  ] as const;
  return (
    <ul className="lines">
      {links.map(([guide, label]) => guide && <li key={label}><Away href={guide.url}>{label}</Away>{guide.note && <span className="quiet">{guide.note}</span>}</li>)}
    </ul>
  );
}

export function Account() {
  const { ws, today, can, change } = useInside();
  const { id } = useParams();
  const navigate = useNavigate();
  const a = ws.assets.find((x) => x.id === id);
  if (!a) return <NotThere what="That account" back="/app/accounts" />;
  const service = serviceById(a.serviceId);
  const tasks = openTasks(ws).filter((t) => t.assetId === a.id);
  const standing = assetStanding(a, tasks, today);
  const access = ws.access.filter((x) => x.assetId === a.id && x.status === 'active');
  const credentials = ws.credentials.filter((c) => c.assetId === a.id);
  const evidence = ws.evidence.filter((e) => e.assetId === a.id);
  const asked = ws.tasks.some((t) => t.kind === 'confirm_owner' && t.assetId === a.id && isOpen(t));

  return (
    <Page title={a.name} own back={REGISTER} status={<StatusLabel tone={standingTone(standing.kind)}>{standing.word}</StatusLabel>}
      intro={<p>{service && service.name !== a.name ? `${service.name}. ` : ''}{CATEGORIES[a.category].hint}.</p>}
      actions={can.manage && (
        <>
          <Go to={`/app/accounts/${a.id}/edit`}>Edit details</Go>
          <ActButton look="plain" work={() => change('POST', `/assets/${a.id}/reviewed`)} done="Marked as reviewed today">I’ve reviewed this today</ActButton>
          {a.verification !== 'checked' && !asked && assigneeOptions(ws).length > 1 && <DialogButton label="Ask who owns it" title={`Ask who owns ${a.name}`}>{(close) => <AskOwner asset={a} close={close} />}</DialogButton>}
        </>
      )}>
      {tasks.length > 0 && <Sect title="What to do"><TaskLines tasks={tasks} ws={ws} today={today} /></Sect>}
      <Sect title="Ownership">
        <Facts items={[
          ['Held by', a.owner === 'other' ? <>{a.ownerPersonId ? <Link to={`/app/people/${a.ownerPersonId}`}>{holder(a, ws)}</Link> : holder(a, ws)}, outside the business’s control</> : OWNERS[a.owner]],
          ['Looked after by', a.responsiblePersonId && <Link to={`/app/people/${a.responsiblePersonId}`}>{nameOf(a.responsiblePersonId, ws.people)}</Link>],
          ['How sure are we?', <>{VERIFICATION[a.verification]}{asked && '. We’ve asked someone to confirm it'}</>],
          ws.projects.length > 0 && ['Project', nameOf(a.projectId, ws.projects)],
          ['Importance', CRITICALITY[a.criticality]],
          ['Renews on', a.renewsOn && formatDay(a.renewsOn)],
          ['Last reviewed', a.reviewedAt && formatDay(a.reviewedAt)],
          a.notes !== '' && ['Notes', <Typed key="notes" text={a.notes} />],
        ]} />
      </Sect>
      <Sect title="Getting in">
        <Facts items={[
          ['Two-step sign-in', <StatusLabel key="t" tone={TWO_STEP_TONE[a.twoStep]}>{TWO_STEP[a.twoStep]}</StatusLabel>],
          ['Getting back in', <StatusLabel key="r" tone={RECOVERY_TONE[a.recovery]}>{RECOVERY[a.recovery]}</StatusLabel>],
          ['Recovery contact', a.recoveryContact],
          ['Sign-in kept', STORAGE[a.storage]],
        ]} />
        {service && (service.secure || service.recovery || service.people || service.transfer) && <><h3>{service.name}’s own instructions</h3><OfficialHelp service={service} /></>}
      </Sect>
      <Sect title="Who can get in" action={can.manage && <DialogButton small label="Record access" title={`Who can get into ${a.name}?`}>{(close) => <AccessForm assetId={a.id} close={close} />}</DialogButton>}>
        {access.length ? (
          <ul className="lines">{access.map((x) => (
            <li key={x.id}><span><Link to={`/app/people/${x.personId}`}>{nameOf(x.personId, ws.people)}</Link><span className="under">{{ owner: 'Owner', admin: 'Administrator', member: 'Limited access' }[x.level]}. <span className={x.endsOn && x.endsOn < today ? 'late' : undefined}>{until(x, today)}</span></span></span>{can.manage && <AccessButtons entry={x} />}</li>
          ))}</ul>
        ) : <p className="quiet">Nobody is recorded. Look at the team settings in {a.name} and add everyone you find, including yourself.</p>}
      </Sect>
      <Sect title="Passwords and keys" note="Labels only, never the values.">
        {credentials.length ? <ul className="lines">{credentials.map((c) => <li key={c.id}><Link to={`/app/credentials/${c.id}`}>{c.label}</Link><span className="quiet">{credentialDone(c) ? 'Finished' : CREDENTIAL_ACTIONS[c.action].label}</span></li>)}</ul> : <p className="quiet">None listed for this account.</p>}
        {can.manage && <div className="row"><Go look="plain" small to={`/app/credentials/new?for=${a.id}`}>List one</Go></div>}
      </Sect>
      <Sect title="Evidence" note="Whatever shows that this record is right: what you saw, and when, or a link to an invoice." action={can.manage && <DialogButton small label="Add evidence" title={`Evidence for ${a.name}`}>{(close) => <EvidenceForm asset={a} close={close} />}</DialogButton>}>
        {evidence.length ? (
          <ul className="lines">{evidence.map((e) => (
            <li key={e.id}>
              <span>{e.note && <Typed text={e.note} />}{e.url && <Away href={e.url}>{e.url.replace('https://', '')}</Away>}<span className="under">Added by {e.by}, <When at={e.at} /></span></span>
              {can.manage && <AskFirst label={<>Remove<span className="sr"> this evidence</span></>} title="Remove this evidence?" confirm="Remove evidence" done="Evidence removed" work={() => change('DELETE', `/evidence/${e.id}`)}><p>If it’s the only evidence for {a.name}, the record goes back to “{VERIFICATION.stated}”.</p></AskFirst>}
            </li>
          ))}</ul>
        ) : <p className="quiet">None yet. A short note is enough, such as “Signed in on 3 March and saw the company listed as the account holder”.</p>}
      </Sect>
      {can.manage && approversFor(ws).length > 0 && (
        <Sect title="Planning a big change?">
          <p>Before you transfer it, change who owns it or switch it off, ask somebody else to agree. Their answer goes on record.</p>
          <div className="row"><Go look="plain" small to={`/app/approvals/new?for=${a.id}`}>Ask for approval</Go></div>
        </Sect>
      )}
      {can.manage && (
        <Sect title="Stopped using it?">
          <p>Close the account at the provider first, then take it off your register.</p>
          <div className="row"><AskFirst look="plain" small label="Remove from the register" title={`Remove ${a.name}?`} confirm="Remove account" done="Account removed" work={async () => { await change('DELETE', `/assets/${a.id}`); void navigate('/app/accounts'); }}><p>This deletes its details, evidence and who had access. The history keeps a line saying it was removed. It doesn’t close the account itself.</p></AskFirst></div>
        </Sect>
      )}
    </Page>
  );
}

const askInput = z.object({ assigneeId: z.string({ error: 'Choose someone.' }).min(1, 'Choose someone.') });
function AskOwner({ asset, close }: { asset: Asset; close: () => void }) {
  const { ws, change } = useInside();
  const form = useForm(askInput, { assigneeId: '' }, async (v) => { await change('POST', `/assets/${asset.id}/ask`, v); close(); }, 'We’ve asked them');
  return (
    <FormBox form={form} button="Ask them" cancel={close}>
      <p>They’ll get a task asking them to look, and say who holds it. Their answer is recorded with their name and the date.</p>
      <SelectField form={form} name="assigneeId" label="Who should we ask?" empty="Choose someone" options={assigneeOptions(ws)} hint="Not here? Invite them in Settings, under Team." />
    </FormBox>
  );
}

function EvidenceForm({ asset, close }: { asset: Asset; close: () => void }) {
  const { change } = useInside();
  const form = useForm(evidenceInput, { note: '', url: '' }, async (v) => { await change('POST', '/evidence', { ...v, assetId: asset.id }); close(); }, 'Evidence added');
  return (
    <FormBox form={form} button="Add evidence" cancel={close}>
      <AreaField form={form} name="note" label="What did you see?" hint="For example, “The billing page shows the company name and my card”." />
      <TextField form={form} name="url" label="Link" type="url" hint="Optional. To a document or email you keep somewhere safe. Starts with https://" />
    </FormBox>
  );
}

/* ---------- Adding one by hand, and editing ---------- */

export function EditAccount() {
  const { ws, change } = useInside();
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const asset = ws.assets.find((a) => a.id === id);
  const kind = CATEGORY_IDS.find((c) => c === params.get('kind'));
  const form = useForm(assetForm, asset ? bodyOf(assetForm, asset) : { ...bodyOf(assetForm, { name: 'x', category: kind ?? 'external', criticality: kind && CATEGORIES[kind].essential ? 'essential' : 'important' }), name: '' }, async (v) => {
    const saved = await saveAsset(v, change, asset?.id);
    void navigate(`/app/accounts/${asset?.id ?? saved}`);
  }, asset ? 'Account saved' : 'Account added');
  if (id && !asset) return <NotThere what="That account" back="/app/accounts" />;
  return (
    <Page title={asset ? `Edit ${asset.name}` : 'Add an account'} own={Boolean(asset)} back={asset ? { to: `/app/accounts/${asset.id}`, label: asset.name } : { to: '/app/accounts/add', label: 'Add accounts' }}>
      <FormBox form={form} button={asset ? 'Save' : 'Add account'} cancel={() => void navigate(asset ? `/app/accounts/${asset.id}` : '/app/accounts')}><AssetFields form={form} /></FormBox>
    </Page>
  );
}
