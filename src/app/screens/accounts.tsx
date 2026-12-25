import { useState } from 'react';
import { Link } from 'react-router';
import { CATEGORIES, CATEGORY_IDS } from '../../shared/catalogue/categories.ts';
import { plural } from '../../shared/dates.ts';
import { PROJECT_KINDS, projectInput, type Project, RECOVERY, TWO_STEP } from '../../shared/model.ts';
import { canUseReport, PLANS } from '../../shared/plans.ts';
import { REGISTER_COLUMNS, registerRows, toCsv } from '../../shared/reports.ts';
import { ASSET_STATE, type AssetState, assetStanding, assetState, holder, openTasks } from '../../shared/tasks.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { saveFile } from '../../ui/save-file.ts';
import { RECOVERY_TONE, standingTone, TWO_STEP_TONE } from '../../ui/tones.ts';
import { Button } from '../parts/act.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { AreaField, FormBox, optionsOf, SelectField, TextField, useForm } from '../parts/form.tsx';
import { Away, Empty, Go, Page, Tabs, Typed } from '../parts/page.tsx';
import { bodyOf, DialogButton, nameOf } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

const TABS: [string, string][] = [['/app/accounts', 'Register'], ['/app/accounts/projects', 'Projects']];
const ORDER: AssetState[] = ['action', 'confirm', 'ok'];

/** Says what isn't known as well as what needs doing, so that a gap never reads like good news. */
const inShort = (action: number, confirm: number) => {
  const parts = [action > 0 && `${action} ${action === 1 ? 'needs' : 'need'} action`, confirm > 0 && `${confirm} ${confirm === 1 ? 'has' : 'have'} details to confirm`].filter(Boolean);
  return parts.length ? `${parts.join(', and ')}.` : 'All in order, going by what you’ve recorded.';
};

export function Accounts() {
  const { ws, today, can } = useInside();
  const [state, setState] = useState<AssetState | ''>('');
  const [find, setFind] = useState('');
  const plan = PLANS[ws.business.plan];
  const open = openTasks(ws);
  const rows = ws.assets
    .map((a) => ({ a, state: assetState(a, today), standing: assetStanding(a, open, today) }))
    .sort((x, y) => ORDER.indexOf(x.state) - ORDER.indexOf(y.state) || CATEGORY_IDS.indexOf(x.a.category) - CATEGORY_IDS.indexOf(y.a.category) || x.a.name.localeCompare(y.a.name));
  const shown = rows.filter((r) => (!state || r.state === state) && `${r.a.name} ${CATEGORIES[r.a.category].label} ${holder(r.a, ws)}`.toLowerCase().includes(find.trim().toLowerCase()));
  const count = (s: AssetState) => rows.filter((r) => r.state === s).length;

  if (!rows.length) {
    return (
      <Page title="Accounts and services" tabs={<Tabs label="Accounts" items={TABS} />}>
        <Empty title="Your register is empty" action={can.manage && <><Go to="/app/accounts/add">Choose your services</Go><Go look="plain" to="/app/accounts/import">Bring in a spreadsheet</Go></>}>
          This becomes the one place that says what the business owns and who holds it. Tick the services you use and we’ll set up the rest. No passwords, ever.
        </Empty>
      </Page>
    );
  }
  return (
    <Page title="Accounts and services" intro={<p>{plural(rows.length, 'account')}. {inShort(count('action'), count('confirm'))}</p>} tabs={<Tabs label="Accounts" items={TABS} />}
      actions={can.manage && <><Go to="/app/accounts/add">Add accounts</Go>{count('confirm') > 0 && <Go look="plain" to="/app/accounts/check">Fill in missing details</Go>}</>}>
      {rows.length > 8 && (
        <div className="filters no-print">
          <div className="field"><label htmlFor="find">Find an account</label><input id="find" className="input" type="search" value={find} onChange={(e) => setFind(e.target.value)} /></div>
          <div className="field"><label htmlFor="state">Show</label><select id="state" className="select" value={state} onChange={(e) => setState(e.target.value as AssetState | '')}><option value="">All {rows.length}</option>{ORDER.map((s) => <option key={s} value={s}>{ASSET_STATE[s]} ({count(s)})</option>)}</select></div>
        </div>
      )}
      <table className="cells">
        <thead><tr><th scope="col">Account</th><th scope="col">Held by</th><th scope="col">Two-step sign-in</th><th scope="col">Recovery</th><th scope="col">Status</th></tr></thead>
        <tbody>{shown.map(({ a, standing }) => (
          <tr key={a.id}>
            <th scope="row"><Link to={`/app/accounts/${a.id}`}>{a.name}</Link><span className="under">{CATEGORIES[a.category].label}{a.projectId && `, ${nameOf(a.projectId, ws.projects)}`}</span></th>
            <td data-label="Held by">{holder(a, ws)}</td>
            <td data-label="Two-step sign-in"><StatusLabel tone={TWO_STEP_TONE[a.twoStep]}>{TWO_STEP[a.twoStep]}</StatusLabel></td>
            <td data-label="Recovery"><StatusLabel tone={RECOVERY_TONE[a.recovery]}>{RECOVERY[a.recovery]}</StatusLabel></td>
            <td data-label="Status"><StatusLabel tone={standingTone(standing.kind)}>{standing.word}</StatusLabel></td>
          </tr>
        ))}</tbody>
      </table>
      <p role="status" className={shown.length ? 'sr' : 'quiet'}>{shown.length ? `${plural(shown.length, 'account')} shown` : 'No accounts match that. Try a shorter word, or show all.'}</p>
      <div className="row no-print">
        {canUseReport(ws.business.plan, 'ownership')
          ? <Button look="plain" small onClick={() => saveFile(toCsv([REGISTER_COLUMNS, ...registerRows(ws, today)]), 'account-register.csv', 'text/csv')}>Download as a spreadsheet</Button>
          : <p className="quiet">You’ve used {rows.length} of the {plan.assets} accounts in the free plan. <Link to="/app/settings/billing">Founder Essentials</Link> covers every account and adds the ownership report.</p>}
        {can.manage && <Go look="plain" small to="/app/accounts/import">Bring in a spreadsheet</Go>}
      </div>
    </Page>
  );
}

/* ---------- Projects ---------- */

export function Projects() {
  const { ws, can, change } = useInside();
  return (
    <Page title="Projects" intro={<p>Group accounts by the application or website they belong to. It makes handovers and reviews much simpler.</p>} tabs={<Tabs label="Accounts" items={TABS} />}
      actions={can.manage && <DialogButton look="main" label="Add a project" title="Add a project">{(close) => <ProjectForm close={close} />}</DialogButton>}>
      {!ws.projects.length && <Empty title="No projects yet">If you only have one application, you can skip this. Add projects once you’re running two or more.</Empty>}
      <ul className="tasks">{ws.projects.map((p) => {
        const accounts = ws.assets.filter((a) => a.projectId === p.id);
        return (
          <li key={p.id}>
            <h2 className="own">{p.name}</h2>
            <p>{PROJECT_KINDS[p.kind]}{p.url && <>, <Away href={p.url}>{p.url.replace('https://', '')}</Away></>}</p>
            {p.description && <Typed text={p.description} />}
            <p className="quiet">{accounts.length ? <>Uses {accounts.map((a, i) => <span key={a.id}>{i > 0 && ', '}<Link to={`/app/accounts/${a.id}`}>{a.name}</Link></span>)}</> : 'No accounts linked yet. Open an account and choose this project.'}</p>
            {can.manage && (
              <div className="row">
                <DialogButton look="link" label={<>Edit<span className="sr"> {p.name}</span></>} title={`Edit ${p.name}`}>{(close) => <ProjectForm project={p} close={close} />}</DialogButton>
                <AskFirst label={<>Remove<span className="sr"> {p.name}</span></>} title={`Remove ${p.name}?`} confirm="Remove project" done="Project removed" work={() => change('DELETE', `/projects/${p.id}`)}><p>Its accounts stay in your register. They just won’t be linked to a project any more.</p></AskFirst>
              </div>
            )}
          </li>
        );
      })}</ul>
    </Page>
  );
}

function ProjectForm({ project, close }: { project?: Project; close: () => void }) {
  const { change } = useInside();
  const form = useForm(projectInput, project ? bodyOf(projectInput, project) : { name: '', kind: 'saas', url: '', description: '' }, async (v) => {
    await (project ? change('PUT', `/projects/${project.id}`, v) : change('POST', '/projects', v));
    close();
  }, project ? 'Project saved' : 'Project added');
  return (
    <FormBox form={form} button={project ? 'Save' : 'Add project'} cancel={close}>
      <TextField form={form} name="name" label="Name" />
      <SelectField form={form} name="kind" label="What is it?" options={optionsOf(PROJECT_KINDS)} />
      <TextField form={form} name="url" label="Web address" hint="Optional. Starts with https://" type="url" />
      <AreaField form={form} name="description" label="What does it do?" hint="Optional. A sentence for whoever takes over one day." />
    </FormBox>
  );
}
