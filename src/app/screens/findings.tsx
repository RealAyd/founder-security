import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { formatDay } from '../../shared/dates.ts';
import { type Finding, FINDING_FLOW, FINDING_MOVES, FINDING_STATUS, FINDING_STEPS, type FindingMove, findingTurn, SEVERITIES } from '../../shared/model.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { SEVERITY_TONE } from '../../ui/tones.ts';
import { AssignForm } from '../parts/assign.tsx';
import { AreaField, FormBox, useForm } from '../parts/form.tsx';
import { Empty, Facts, Go, NotThere, Page, Sect, Typed } from '../parts/page.tsx';
import { DialogButton, nameOf } from '../parts/records.tsx';
import { HelpTabs } from '../parts/tabs.tsx';
import { givenTo } from '../parts/task.tsx';
import { useInside } from '../session.tsx';

const RANK = Object.keys(SEVERITIES) as Finding['severity'][];
const finished = (f: Finding) => findingTurn(f.status) === null;
const sorted = (list: Finding[]) => [...list].sort((a, b) => Number(finished(a)) - Number(finished(b)) || RANK.indexOf(a.severity) - RANK.indexOf(b.severity) || a.title.localeCompare(b.title));

export function FindingsTable({ findings }: { findings: Finding[] }) {
  const { ws } = useInside();
  return (
    <table className="cells">
      <thead><tr><th scope="col">Finding</th><th scope="col">How serious</th><th scope="col">Where it’s up to</th><th scope="col">Who’s fixing it</th></tr></thead>
      <tbody>{sorted(findings).map((f) => {
        const turn = findingTurn(f.status);
        const given = givenTo(f.assigneeId, ws);
        return (
          <tr key={f.id}>
            <th scope="row"><Link to={`/app/help/findings/${f.id}`}>{f.title}</Link><span className="under">{f.service}</span></th>
            <td data-label="How serious"><StatusLabel tone={SEVERITY_TONE[f.severity]}>{SEVERITIES[f.severity]}</StatusLabel></td>
            <td data-label="Where it’s up to"><span>{FINDING_STATUS[f.status]}{turn && <span className="under">{turn === 'you' ? 'Your turn' : 'With our team'}</span>}</span></td>
            <td data-label="Who’s fixing it">{given ? <span>{given.charAt(0).toUpperCase() + given.slice(1)}</span> : <span className="quiet">Nobody yet</span>}</td>
          </tr>
        );
      })}</tbody>
    </table>
  );
}

export function Findings() {
  const { ws, can } = useInside();
  const open = ws.findings.filter((f) => !finished(f));
  const done = ws.findings.filter(finished);
  return (
    <Page title="Review findings" tabs={<HelpTabs />} intro={<p>What a person found when they examined your application, and how far each fix has got.</p>}>
      {!ws.findings.length && (
        <Empty title="No findings" action={can.manage && <Go to="/app/help/new?kind=review">Ask for a review</Go>}>
          Findings only come from a review by a person. {can.read && 'What we can see from outside is under Websites. '}An empty list here doesn’t mean your application’s secure.
        </Empty>
      )}
      {open.length > 0 && <Sect wide title="To fix"><FindingsTable findings={open} /></Sect>}
      {done.length > 0 && <Sect wide title="Finished"><FindingsTable findings={done} /></Sect>}
    </Page>
  );
}

/* ---------- One finding ---------- */

export function OneFinding() {
  const { ws, can, change } = useInside();
  const { id } = useParams();
  const f = ws.findings.find((x) => x.id === id);
  if (!f) return <NotThere what="That finding" back={can.read ? '/app/help/findings' : '/app/plan'} />;
  const reached = FINDING_FLOW.indexOf(f.status as (typeof FINDING_FLOW)[number]);
  const moves = FINDING_MOVES[f.status].filter((m) => m.by === 'you' && (can.manage || (can.read === false && !m.managersOnly)));
  const given = givenTo(f.assigneeId, ws);
  return (
    <Page title={f.title} own back={can.read ? { to: '/app/help/findings', label: 'Findings' } : { to: '/app/plan', label: 'Your tasks' }}
      status={<StatusLabel tone={SEVERITY_TONE[f.severity]}>{SEVERITIES[f.severity]}</StatusLabel>} intro={<Typed text={f.impact} />}>
      <Sect title="What’s wrong">
        <Typed text={f.description} />
        <Facts items={[['It affects', f.service], f.projectId !== null && ['Project', nameOf(f.projectId, ws.projects)]]} />
      </Sect>
      <Sect title="How we know"><Typed text={f.evidence} /></Sect>
      <Sect title="What to do about it">
        <Typed text={f.recommendation} />
        <Facts items={[['How much work', f.effort], ['Who’s fixing it', given ? given.charAt(0).toUpperCase() + given.slice(1) : 'Nobody yet']]} />
        {can.manage && !finished(f) && <div className="row"><DialogButton small label={f.assigneeId ? 'Give to someone else' : 'Give to someone'} title="Who should fix this?">{(close) => <AssignForm to={f.assigneeId} what="a review finding to fix" save={(assigneeId) => change('POST', `/findings/${f.id}/assign`, { assigneeId })} close={close} />}</DialogButton></div>}
      </Sect>
      <Sect title="Getting it fixed" note="Code that runs isn’t proof that a problem has gone, so every fix goes through the same steps.">
        {f.status === 'accepted' ? <><p className="note"><strong>You’ve accepted this risk.</strong> Nobody is working on it, and the problem is still there. Your reason is recorded below.</p><Moves finding={f} moves={moves} /></> : (
          <ol className="flow">{FINDING_FLOW.map((step, i) => {
            const now = i === reached + 1;
            return (
              <li key={step} className={i <= reached ? 'is-done' : now ? undefined : 'is-later'}>
                <h3>{FINDING_STEPS[step][0]}</h3>
                {i > reached && <p>{FINDING_STEPS[step][1]}</p>}
                {now && <><p><strong>{moves.some((m) => m.to !== 'accepted') ? 'This is waiting for you.' : findingTurn(f.status) === 'us' ? 'Our team is doing this now.' : 'This is waiting for the business.'}</strong></p><Moves finding={f} moves={moves} /></>}
              </li>
            );
          })}</ol>
        )}
      </Sect>
      <Sect title="Checks and decisions">{f.verification ? <Typed text={f.verification} /> : <p className="quiet">Nothing yet. What we test and what you decide is kept here, with the date.</p>}</Sect>
      <Sect title="What this doesn’t cover"><Typed text={f.limitations} /><p className="quiet">Last updated {formatDay(f.updatedAt)}.</p></Sect>
    </Page>
  );
}

const ASK: Partial<Record<Finding['status'], { title: string; about?: string; label: string; hint: string; button: string }>> = {
  approved: { title: 'Approve this correction?', about: 'This lets the fix go ahead in a test environment. Your live application stays as it is until you release the change.', label: 'Anything to add?', hint: 'Optional.', button: 'Approve it' },
  accepted: { title: 'Accept this risk?', about: 'The problem will still be there, and nobody will work on it. You can reopen it at any time.', label: 'Why are you accepting it?', hint: 'Kept with the finding, with your name and today’s date.', button: 'Accept the risk' },
  testing: { title: 'Ready for us to check?', label: 'Where is the test version, and what did you change?', hint: 'A web address and a sentence is enough. Never include a password, and don’t send us to your live application.', button: 'Ask for a check' },
  released: { title: 'Is the fix live?', label: 'When was it released?', hint: 'Optional. Anything else that changed at the same time is useful too.', button: 'Yes, it’s live' },
  confirmed: { title: 'Reopen this finding?', label: 'What has changed?', hint: 'Optional.', button: 'Reopen it' },
};
const Moves = ({ finding, moves }: { finding: Finding; moves: FindingMove[] }) => moves.length > 0 && (
  <div className="row">{moves.map((m) => <DialogButton key={m.to} small look={m.to === 'accepted' ? 'link' : 'main'} label={m.label} title={ASK[m.to]!.title}>{(close) => <MoveForm finding={finding} move={m} close={close} />}</DialogButton>)}</div>
);

function MoveForm({ finding: f, move, close }: { finding: Finding; move: FindingMove; close: () => void }) {
  const { change } = useInside();
  const ask = ASK[move.to]!;
  const input = z.object({ note: move.needs === 'note' ? z.string().trim().min(10, 'Say why, in a sentence, for the record.').max(1000) : z.string().trim().max(1000) });
  const form = useForm(input, { note: '' }, async (v) => { await change('POST', `/findings/${f.id}/move`, { to: move.to, note: v.note }); close(); }, FINDING_STATUS[move.to]);
  return (
    <FormBox form={form} button={ask.button} cancel={close}>
      {ask.about && <p>{ask.about}</p>}
      <AreaField form={form} name="note" label={ask.label} hint={ask.hint} />
    </FormBox>
  );
}
