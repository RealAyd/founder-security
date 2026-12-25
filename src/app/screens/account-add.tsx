import { type ChangeEvent, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from '../../shared/catalogue/categories.ts';
import { serviceById, servicesIn } from '../../shared/catalogue/services.ts';
import { STACKS } from '../../shared/catalogue/stacks.ts';
import { formatDay, listOf, plural } from '../../shared/dates.ts';
import { type Import, readRegister } from '../../shared/import.ts';
import { PLANS } from '../../shared/plans.ts';
import { unknowns } from '../../shared/tasks.ts';
import { Button, Problem, useAct } from '../parts/act.tsx';
import { AssetQuestions, assetForm, saveAsset } from '../parts/asset-form.tsx';
import { FormBox, useForm } from '../parts/form.tsx';
import { Away, Empty, Go, Page, Sect } from '../parts/page.tsx';
import { bodyOf } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

const REGISTER = { to: '/app/accounts', label: 'Accounts and services' };
/** Where a key on the rack can come from. An app builder holds the code and runs it too. */
const KINDS: Record<string, CategoryId[]> = { hosting: ['hosting', 'builder'], code: ['code', 'builder'] };

/** "I built it with Lovable, Supabase, GitHub and Stripe." Tick them and the register, tasks and checks follow. */
export function AddAccounts() {
  const { ws, change } = useInside();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<string[]>([]);
  const { act, busy, problem } = useAct();
  const kind = params.get('kind') ?? '';
  const only = KINDS[kind] ?? CATEGORY_IDS.filter((c) => c === kind);
  const have = new Set(ws.assets.map((a) => a.serviceId));
  const room = PLANS[ws.business.plan].assets - ws.assets.length;
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const add = () => act(async () => {
    await change('POST', '/assets/bulk', { items: chosen.map((serviceId) => ({ serviceId })) });
    void navigate('/app/accounts/check');
  }, `${plural(chosen.length, 'account')} added`);
  const first = params.get('first') === 'yes';

  return (
    <Page title={first ? 'What does your business run on?' : 'Add accounts'} back={first ? undefined : REGISTER}
      intro={<p>Tick everything you use. You’ll answer four quick questions about each one next, and never type a password.</p>}>
      {!only.length && (
        <Sect title="Common sets" note="Start from the one closest to yours, then change it.">
          <div className="row">{STACKS.map((s) => {
            const open = s.services.filter((id) => !have.has(id));
            const on = open.length > 0 && open.every((id) => chosen.includes(id));
            return <Button key={s.id} look={on ? 'main' : 'plain'} small pressed={on} onClick={() => setChosen((c) => (on ? c.filter((x) => !open.includes(x as never)) : [...new Set([...c, ...open])]))}>{s.label}</Button>;
          })}</div>
        </Sect>
      )}
      {(only.length ? only : CATEGORY_IDS).map((c) => (
        <Sect key={c} title={CATEGORIES[c].label} note={CATEGORIES[c].hint}>
          <div className="services">{servicesIn(c).map((s) => (
            <label key={s.id} className="choice"><input type="checkbox" checked={have.has(s.id) || chosen.includes(s.id)} disabled={have.has(s.id)} onChange={() => toggle(s.id)} /><span>{s.name}{have.has(s.id) && <span className="quiet"> (added)</span>}</span></label>
          ))}</div>
        </Sect>
      ))}
      <Sect title="Something else?" note="Anything with a sign-in that the business would miss.">
        <div className="row">
          <Go look="plain" to={`/app/accounts/new${only[0] ? `?kind=${only[0]}` : ''}`}>Add one that isn’t listed</Go>
          {only.length > 0 ? <Button look="plain" onClick={() => setParams({})}>Show every kind</Button> : <Go look="plain" to="/app/accounts/import">Bring in a spreadsheet</Go>}
          {first && <Link to="/app">Skip this for now</Link>}
        </div>
      </Sect>
      {chosen.length > 0 && (
        <div className="tray">
          <p><strong>{chosen.length} chosen.</strong> {listOf(chosen.map((id) => serviceById(id)!.name))}</p>
          {chosen.length > room && <p>The free plan has room for {room > 0 ? `${room} more` : 'no more accounts'}. <Link to="/app/settings/billing">See Founder Essentials</Link>, or take some off.</p>}
          <Problem error={problem} />
          <div className="row"><Button look="light" busy={busy || chosen.length > room} onClick={() => void add()}>Add {plural(chosen.length, 'account')}</Button></div>
        </div>
      )}
    </Page>
  );
}

/* ---------- Four quick questions about each account ---------- */

export function CheckAccounts() {
  const { ws } = useInside();
  // Fixed when the page opens, so answering one doesn't renumber the rest.
  const [queue] = useState(() => ws.assets.filter((a) => unknowns(a).length).map((a) => a.id));
  const [at, setAt] = useState(0);
  const asset = ws.assets.find((a) => a.id === queue[at]);
  if (!asset) {
    const left = ws.assets.filter((a) => unknowns(a).length).length;
    return (
      <Page title={queue.length ? 'That’s all of them' : 'Nothing is missing'} intro={<p>{left ? `${plural(left, 'account')} still ${left === 1 ? 'has' : 'have'} something marked “not sure”. They’re on your action plan, so you can come back to them.` : 'Every account has its details filled in.'}</p>}>
        <div className="row"><Go to="/app">See who holds your keys</Go><Go look="plain" to="/app/plan">Open your action plan</Go></div>
      </Page>
    );
  }
  return <CheckOne key={asset.id} id={asset.id} place={`${at + 1} of ${queue.length}`} next={() => { setAt(at + 1); window.scrollTo({ top: 0 }); document.querySelector('h1')?.focus({ preventScroll: true }); }} />;
}

function CheckOne({ id, place, next }: { id: string; place: string; next: () => void }) {
  const { ws, change } = useInside();
  const asset = ws.assets.find((a) => a.id === id)!;
  const service = serviceById(asset.serviceId);
  const form = useForm(assetForm, { ...bodyOf(assetForm, { ...asset, newName: '', newKind: 'developer' }) }, async (v) => { await saveAsset(v, change, id); next(); });
  return (
    <Page title={asset.name} own back={REGISTER} intro={<p>Account {place}. Answer what you know. “Not sure” is fine, and goes on your list to find out.</p>}>
      {service?.secure && <p>Not sure where to look? <Away href={service.secure.url}>{service.name}’s own sign-in help</Away></p>}
      <FormBox form={form} button="Save and carry on" extra={<Button look="link" onClick={next}>Skip this one</Button>}><AssetQuestions form={form} /></FormBox>
    </Page>
  );
}

/* ---------- From a spreadsheet ---------- */

export function ImportAccounts() {
  const { ws, change } = useInside();
  const [read, setRead] = useState<Import | null>(null);
  const { act, busy, problem } = useAct();
  const navigate = useNavigate();
  const names = useMemo(() => ws.assets.map((a) => a.name), [ws.assets]);
  const room = PLANS[ws.business.plan].assets - ws.assets.length;
  // Dates are shown in words, so a month and a day that swapped places are easy to spot.
  const dated = read?.ok && read.items.some((i) => i.renewsOn);

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRead(file.size > 1_000_000 ? { ok: false, message: 'That file is too big to be a list of accounts. Save only the sheet you need as a CSV file.' } : readRegister(await file.text(), names));
  };
  const add = (items: (Import & { ok: true })['items']) => act(async () => {
    for (let i = 0; i < items.length; i += 60) await change('POST', '/assets/bulk', { items: items.slice(i, i + 60) });
    void navigate('/app/accounts/check');
  }, `${plural(items.length, 'account')} added`);

  return (
    <Page title="Bring in a spreadsheet" back={REGISTER} intro={<p>If you already keep a list of your accounts, save it as a CSV file and choose it here. Your browser reads it. Only the accounts you confirm are sent to us.</p>}>
      <Sect title="Before you start">
        <ul className="plain-list">
          <li>One row for each account, with a heading at the top of each column.</li>
          <li>We understand these headings: Account, Service, Category, Owner, Two-step sign-in, Recovery, Recovery contact, Importance, Renewal date and Notes. Only Account is needed.</li>
          <li><strong>Take out any column of passwords, keys or codes first.</strong> We refuse files that have one, including exports from a password manager.</li>
        </ul>
      </Sect>
      <Sect title="Your file">
        <div className="field"><label htmlFor="file">Choose a CSV file</label><input id="file" className="input" type="file" accept=".csv,text/csv,.tsv,.txt" onChange={(e) => void choose(e)} /></div>
        {read && !read.ok && <p className="note is-error" role="alert">{read.message}</p>}
        {read?.ok && (
          <div className="stack" role="status">
            {read.already.length > 0 && <p>{listOf(read.already)} {read.already.length === 1 ? 'is' : 'are'} already in your register, so we’ll leave {read.already.length === 1 ? 'it' : 'them'} alone.</p>}
            {read.unread.length > 0 && <p className="quiet">We don’t use these columns, and won’t send them: {listOf(read.unread)}.</p>}
            {read.undated.length > 0 && <p className="note is-warning">We couldn’t read the renewal date for {read.undated.length > 4 ? plural(read.undated.length, 'account') : listOf(read.undated)}. What the file said will be in {read.undated.length === 1 ? 'its' : 'their'} notes, so you can add the date yourself.</p>}
            {read.items.length > 0 ? (
              <>
                <table className="cells">
                  <thead><tr><th scope="col">Account</th><th scope="col">Kind</th>{dated && <th scope="col">Renews</th>}</tr></thead>
                  <tbody>{read.items.map((i) => <tr key={i.name}><th scope="row">{i.name}</th><td data-label="Kind">{CATEGORIES[i.category!].label}</td>{dated && <td data-label="Renews">{i.renewsOn ? formatDay(i.renewsOn) : <span className="quiet">No date</span>}</td>}</tr>)}</tbody>
                </table>
                {read.items.length > room && <p className="note is-warning">Your plan has room for {room > 0 ? `${room} more` : 'no more accounts'}. <Link to="/app/settings/billing">See what each plan includes</Link>, or shorten the file.</p>}
                <Problem error={problem} />
                <Button busy={busy || read.items.length > room} onClick={() => void add(read.items)}>Add {plural(read.items.length, 'account')}</Button>
              </>
            ) : <Empty title="Nothing new to add">Everything in that file is already here.</Empty>}
          </div>
        )}
      </Sect>
    </Page>
  );
}
