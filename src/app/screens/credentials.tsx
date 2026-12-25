import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { serviceById } from '../../shared/catalogue/services.ts';
import { SECRET_MANAGERS, VAULTS } from '../../shared/catalogue/vaults.ts';
import { formatDay, listOf, plural } from '../../shared/dates.ts';
import { type Credential, CREDENTIAL_ACTIONS, CREDENTIAL_KINDS, type CredentialStage, credentialInput, SEEN_IN, type Workspace } from '../../shared/model.ts';
import { credentialDone, stageLabel, stagesFor, suggestAction } from '../../shared/tasks.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { ActButton } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, CheckField, ChecksField, ChoiceField, FormBox, optionsOf, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Away, Empty, Facts, Go, NotThere, Page, Sect, Tabs, Typed } from '../parts/page.tsx';
import { assetOptions, bodyOf, nameOf } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

const LIST = { to: '/app/credentials', label: 'Credentials' };
const TABS: [string, string][] = [['/app/credentials', 'Passwords and keys'], ['/app/credentials/vault', 'Where you keep them']];
const vaultsOf = (ws: Workspace) => ws.assets.filter((a) => a.category === 'vault');
const ACTIONS = Object.keys(CREDENTIAL_ACTIONS) as Credential['action'][];
const SOONEST: Credential['action'][] = ['replace', 'revoke', 'confirm', 'transfer', 'review', 'leave'];
const progress = (c: Credential) => ({ done: stagesFor(c).filter((s) => c.stages[s]).length, of: stagesFor(c).length });

export function Credentials() {
  const { ws, can } = useInside();
  const list = [...ws.credentials].sort((a, b) => Number(credentialDone(a)) - Number(credentialDone(b)) || SOONEST.indexOf(a.action) - SOONEST.indexOf(b.action) || a.label.localeCompare(b.label));
  const vault = vaultsOf(ws)[0];
  const left = list.filter((c) => !credentialDone(c)).length;
  return (
    <Page title="Credentials" tabs={<Tabs label="Credentials" items={TABS} />}
      intro={<p>A list of the passwords and keys your business depends on, and what should happen to each. {list.length > 0 && (left ? `${left} of ${list.length} still ${left === 1 ? 'needs' : 'need'} something doing.` : 'They’re all dealt with.')}</p>}
      actions={can.manage && list.length > 0 && <Go to="/app/credentials/new">List another</Go>}>
      <p className="note"><strong>Only ever write a name for it, such as “Stripe live key”.</strong> Never the password or key itself. If you paste one by mistake, we’ll stop it before it leaves your browser.</p>
      {!vault && <p className="note is-warning">You haven’t recorded a password manager yet. Set one up first, so there’s somewhere safe to move things to. <Link to="/app/credentials/vault">Choose one</Link></p>}
      {list.length ? (
        <table className="cells">
          <thead><tr><th scope="col">Password or key</th><th scope="col">Account</th><th scope="col">What to do</th><th scope="col">Progress</th></tr></thead>
          <tbody>{list.map((c) => {
            const p = progress(c);
            return (
              <tr key={c.id}>
                <th scope="row"><Link to={`/app/credentials/${c.id}`}>{c.label}</Link><span className="under">{CREDENTIAL_KINDS[c.kind]}</span></th>
                <td data-label="Account">{c.assetId ? <Link to={`/app/accounts/${c.assetId}`}>{nameOf(c.assetId, ws.assets)}</Link> : <span className="quiet">Not linked</span>}</td>
                <td data-label="What to do">{CREDENTIAL_ACTIONS[c.action].label}</td>
                <td data-label="Progress">{credentialDone(c) ? <StatusLabel tone="good">{p.of ? 'Finished' : 'Nothing to do'}</StatusLabel> : <StatusLabel tone={c.action === 'replace' ? 'attention' : 'improve'}>{p.done ? `${p.done} of ${p.of} steps` : 'Not started'}</StatusLabel>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      ) : (
        <Empty title="Where have your passwords and keys been?" action={can.manage && <Go to="/app/credentials/new">List the first one</Go>}>
          Look back through WhatsApp, Slack, email, notes and any AI chat you’ve used to build. For each password or key you find, list its name here. We’ll suggest what to do about it and in what order.
        </Empty>
      )}
      <Sect title="Rather have help?">
        <p>We can sit with you while you move everything into a password manager you control. You do the typing. We never see a password, and never ask for one.</p>
        <div className="row"><Go look="plain" small to="/app/help/new?kind=vault">Ask about guided setup</Go></div>
      </Sect>
    </Page>
  );
}

/* ---------- One password or key ---------- */

const HOW: Record<CredentialStage, (where: string, vault: string) => string> = {
  replaced: (where) => `Create a new one in ${where}. Leave the old one working for now, so nothing stops.`,
  stored: (_, vault) => `Save it in ${vault}, or in a secret manager if it’s your application that uses it. Type it there, never here.`,
  verified: () => 'Sign in, take a test payment, send a test email: whatever uses it. If something breaks, put the old one back and try again.',
  revoked: (where) => `Cancel the old one in ${where}. This is the step that makes the copies out there useless.`,
  cleaned: () => 'Delete the old messages, notes and files yourself, but only now that everything else is done. We never delete anything for you.',
};

export function OneCredential() {
  const { ws, can, change } = useInside();
  const { id } = useParams();
  const navigate = useNavigate();
  const c = ws.credentials.find((x) => x.id === id);
  if (!c) return <NotThere what="That credential" back="/app/credentials" />;
  const stages = stagesFor(c);
  const next = stages.find((s) => !c.stages[s]);
  const account = nameOf(c.assetId, ws.assets);
  const vault = vaultsOf(ws)[0]?.name ?? 'your password manager';
  const how = (s: CredentialStage) => (c.action === 'confirm' ? 'Ask whoever set it up, and look at whose name and email address the account is in.' : c.action === 'review' ? 'Ask what uses it, and what would stop if it changed. Then choose what should happen to it.' : HOW[s](account || 'the provider’s settings', vault));
  const last = [...stages].reverse().find((s) => c.stages[s]);
  return (
    <Page title={c.label} own back={LIST} intro={<p>{CREDENTIAL_ACTIONS[c.action].meaning}.</p>} actions={can.manage && <Go look="plain" to={`/app/credentials/${c.id}/edit`}>Edit</Go>}
      status={credentialDone(c) ? <StatusLabel tone="good">{stages.length ? 'Finished' : 'Nothing to do'}</StatusLabel> : <StatusLabel tone={c.action === 'replace' ? 'attention' : 'improve'}>{CREDENTIAL_ACTIONS[c.action].label}</StatusLabel>}>
      {stages.length > 0 && (
        <Sect title="Do these in order">
          <ol className="flow">{stages.map((s) => {
            const at = c.stages[s];
            return (
              <li key={s} className={at ? 'is-done' : s === next ? undefined : 'is-later'}>
                <h3>{stageLabel(c.action, s)}</h3>
                {at ? <p className="quiet"><StatusLabel tone="good">Done</StatusLabel> {formatDay(at, 'short')}</p> : <p>{how(s)}</p>}
                {can.manage && s === next && <div className="row"><ActButton small work={() => change('POST', `/credentials/${c.id}/stage`, { stage: s, done: true })} done="Step recorded">I’ve done this</ActButton></div>}
                {can.manage && at && s === last && <div className="row"><ActButton look="link" work={() => change('POST', `/credentials/${c.id}/stage`, { stage: s, done: false })} done="Step undone">Undo</ActButton></div>}
              </li>
            );
          })}</ol>
          {!next && (c.action === 'confirm' || c.action === 'review') && can.manage && <div className="note stack"><p>Now you know more about it, decide what should happen to it.</p><Go small to={`/app/credentials/${c.id}/edit`}>Choose what to do</Go></div>}
        </Sect>
      )}
      <Sect title="About it">
        <Facts items={[
          ['Kind', CREDENTIAL_KINDS[c.kind]],
          ['Account', c.assetId && <Link to={`/app/accounts/${c.assetId}`}>{account}</Link>],
          ['Copies have been in', c.seenIn.length ? listOf(c.seenIn.map((s, i) => (i ? SEEN_IN[s].charAt(0).toLowerCase() + SEEN_IN[s].slice(1) : SEEN_IN[s]))) : 'Nowhere else that you know of'],
          c.duplicate && ['Used more than once', 'Yes. Give each place its own, so one leak doesn’t open several doors.'],
          c.notes !== '' && ['Notes', <Typed key="n" text={c.notes} />],
          ['Listed on', formatDay(c.createdAt)],
        ]} />
      </Sect>
      {can.manage && (
        <Sect title="No longer exists?">
          <div className="row"><AskFirst look="plain" small label="Remove from the list" title={`Remove ${c.label}?`} confirm="Remove" done="Removed from the list" work={async () => { await change('DELETE', `/credentials/${c.id}`); void navigate('/app/credentials'); }}><p>This only takes it off this list. It doesn’t cancel anything at the provider, so do that first if it still works.</p></AskFirst></div>
        </Sect>
      )}
    </Page>
  );
}

export function EditCredential() {
  const { ws, change } = useInside();
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const c = ws.credentials.find((x) => x.id === id);
  const about = ws.assets.find((a) => a.id === params.get('for'))?.id ?? null;
  // Until somebody chooses for themselves, the action follows the places they tick.
  const [chosen, setChosen] = useState(Boolean(c));
  const form = useForm(credentialInput, c ? bodyOf(credentialInput, c) : { label: '', kind: 'password', action: 'leave', assetId: about, seenIn: [], duplicate: false, notes: '' }, async (v) => {
    const saved = await (c ? change('PUT', `/credentials/${c.id}`, v) : change('POST', '/credentials', v));
    void navigate(`/app/credentials/${c?.id ?? saved}`);
  }, c ? 'Saved' : 'Added to your list');
  if (id && !c) return <NotThere what="That credential" back="/app/credentials" />;
  const suggested = suggestAction(form.values.seenIn ?? []);
  const set: typeof form.set = (key, value) => {
    form.set(key, value);
    if (key === 'action') setChosen(true);
    if (key === 'seenIn' && !chosen) form.set('action', suggestAction(value as Credential['seenIn']));
  };
  const wired = { ...form, set };
  return (
    <Page title={c ? `Edit ${c.label}` : 'List a password or key'} own={Boolean(c)} back={c ? { to: `/app/credentials/${c.id}`, label: c.label } : LIST} intro={<p>Give it a name you’d recognise. Never the password or key itself.</p>}>
      <FormBox form={wired} button={c ? 'Save' : 'Add to the list'} cancel={() => void navigate(c ? `/app/credentials/${c.id}` : '/app/credentials')}>
        <TextField form={wired} name="label" label="What do you call it?" hint="For example, “Stripe live key” or “Password for the old hosting account”." />
        <div className="pair">
          <SelectField form={wired} name="kind" label="What is it?" options={optionsOf(CREDENTIAL_KINDS)} />
          <SelectField form={wired} name="assetId" label="Which account is it for?" empty="Not sure, or not listed" options={assetOptions(ws)} />
        </div>
        <ChecksField columns form={wired} name="seenIn" label="Where might there be a copy?" hint="Include places you’ve since deleted it from. If it has only ever been in your password manager, leave these empty." options={optionsOf(SEEN_IN)} />
        <CheckField form={wired} name="duplicate" label="The same one is used in more than one place" />
        <ChoiceField form={wired} name="action" label="What should happen to it?" options={ACTIONS.map((k) => { const a = CREDENTIAL_ACTIONS[k]; return [k, k === suggested ? <>{a.label} <strong>(suggested)</strong></> : a.label, a.meaning] as const; })} />
        <AreaField form={wired} name="notes" label="Notes" hint="Optional. What uses it, and who set it up." />
      </FormBox>
    </Page>
  );
}

/* ---------- Choosing a password manager ---------- */

export function VaultChoice() {
  const { ws, can, change } = useInside();
  const mine = vaultsOf(ws);
  const chosen = VAULTS.filter((v) => mine.some((a) => a.serviceId === v.id));
  const shown = chosen.length ? chosen : VAULTS;
  const loose = ws.assets.filter((a) => a.storage === 'elsewhere').length;
  return (
    <Page title="Credentials" tabs={<Tabs label="Credentials" items={TABS} />}
      intro={<p>{mine.length ? `You keep passwords in ${listOf(mine.map((a) => a.name))}. ${loose ? `${plural(loose, 'account')} ${loose === 1 ? 'is' : 'are'} still kept somewhere else.` : ''}` : 'Pick one password manager and put everything in it. It belongs to you, and we never have a way in.'}</p>}>
      <Sect title={chosen.length ? 'Using it well' : 'Choose one'} note={chosen.length ? undefined : 'All of these are established and well supported. The right one is the one you’ll use.'}>
        <ul className="tasks">{shown.map((v) => {
          const have = mine.find((a) => a.serviceId === v.id);
          return (
            <li key={v.id}>
              <h3>{v.name}</h3>
              {!have && <p>Suits {v.suits.charAt(0).toLowerCase()}{v.suits.slice(1)}</p>}
              <ul className="lines">{[v.start, v.import, v.share, v.emergency].map((l) => l && <li key={l.url}><Away href={l.url}>{l.label}</Away></li>)}</ul>
              {can.manage && !have && <div className="row"><ActButton small look="plain" work={() => change('POST', '/assets/bulk', { items: [{ serviceId: v.id }] })} done={`${v.name} added to your register`}>We use {v.name}</ActButton></div>}
              {have && <p className="quiet">In your register as <Link to={`/app/accounts/${have.id}`}>{have.name}</Link></p>}
            </li>
          );
        })}</ul>
        {!mine.length && can.manage && <p>Using something else? <Link to="/app/accounts/new?kind=vault">Record it here</Link>.</p>}
      </Sect>
      <Sect title="Moving in safely">
        <ol className="steps">
          <li>Choose a long master password you use nowhere else. Write it down once and lock it away. <strong>Never give it to anyone, including us.</strong></li>
          <li>Turn on two-step sign-in for the password manager itself, and save its recovery kit on paper.</li>
          <li>Bring in what your browser has saved, using the password manager’s own import page. If that makes a file on your computer, delete the file and empty the bin as soon as you’ve checked the import. Anyone who opens it can read every password.</li>
          <li>Look through what came across. Imports often make duplicates, so compare before you delete anything.</li>
          <li>Sign in to two or three accounts using only the new copy. Then turn off saving in your browser.</li>
          <li>Set up emergency access for someone you trust.</li>
        </ol>
      </Sect>
      <Sect title="Keys your application uses" note="A password manager is for people. Software needs a secret manager.">
        <p>Keep these in your hosting company’s own settings, usually called “environment variables” or “secrets”, or in one of these. Never in the code.</p>
        <ul className="lines">{SECRET_MANAGERS.map((l) => <li key={l.url}><Away href={l.url}>{l.label}</Away></li>)}</ul>
        {ws.assets.some((a) => a.category === 'hosting' && serviceById(a.serviceId)) && <p className="quiet">Yours will be in the settings of {listOf(ws.assets.filter((a) => a.category === 'hosting').map((a) => a.name))}.</p>}
      </Sect>
    </Page>
  );
}
