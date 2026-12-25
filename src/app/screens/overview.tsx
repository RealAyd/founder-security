import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AREAS, STATUS } from '../../shared/assessment/types.ts';
import { formatDay, plural, relativeDay } from '../../shared/dates.ts';
import { approvalTitle } from '../../shared/model.ts';
import { comingUp, rackKeys, rackSummary, waitingForYou } from '../../shared/overview.ts';
import { PLANS } from '../../shared/plans.ts';
import { areaStates, openTasks, unknowns } from '../../shared/tasks.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { Rack } from '../../ui/rack.tsx';
import { Empty, Go, Sect, usePageHead } from '../parts/page.tsx';
import { TaskLines } from '../parts/task.tsx';
import { WebsiteLines } from '../parts/websites.tsx';
import { passkeysWork } from '../passkeys.ts';
import { keysSeen, useInside } from '../session.tsx';

/** On a narrow tag, a web address breaks at a dot rather than in the middle of a word. */
const atDots = (name: string) => name.split(/(?=[.@]\w)/).map((part, i) => <Fragment key={part + i}>{i > 0 && <wbr />}{part}</Fragment>);

export function Overview() {
  const { ws, me, today, can } = useInside();
  const head = usePageHead('Overview');
  const bid = ws.business.id;
  const keys = rackKeys(ws);
  const [moved] = useState(() => new Set(keys.filter((k) => keysSeen.has(`${bid}:${k.id}`) && keysSeen.get(`${bid}:${k.id}`) !== k.state).map((k) => k.id as string)));
  useEffect(() => { for (const k of rackKeys(ws)) keysSeen.set(`${ws.business.id}:${k.id}`, k.state); }, [ws]);

  const open = openTasks(ws);
  const areas = areaStates(ws, today);
  const coming = comingUp(ws, today).slice(0, 6);
  const { asked } = waitingForYou(ws);
  const unclear = ws.assets.filter((a) => unknowns(a).length).length;

  return (
    <>
      <section className="band">
        <div className="band-words"><h1 ref={head} tabIndex={-1}>Who holds your keys</h1><p>{rackSummary(keys)}</p></div>
        <div className="band-rack">
          <Rack moved={moved} slots={keys.map((k) => ({
            id: k.id, label: k.label, state: k.state,
            children: k.asset
              ? <><Link className="tag-link" to={`/app/accounts/${k.asset.id}`}>{atDots(k.asset.name)}</Link><span className="tag-who">{k.state === 'held' ? k.holder : k.state === 'away' ? `With ${k.holder}` : k.holder}{k.more > 0 && `, and ${k.more} more`}</span></>
              : can.manage ? <Link className="tag-link" to={`/app/accounts/add?kind=${k.id}`}>Add yours</Link> : <span className="tag-who">Not added yet</span>,
          }))} />
        </div>
        {can.manage && (
          <div className="row">
            <Link className={`button${ws.assets.length ? ' is-line' : ' is-light'}`} to="/app/accounts/add">Add accounts</Link>
            {unclear > 0 && <Link className="button is-light" to="/app/accounts/check">Check {plural(unclear, 'account')} with missing details</Link>}
          </div>
        )}
      </section>

      <div className="page">
        {asked.length > 0 && (
          <Sect title="Waiting for your answer">
            <ul className="lines">{asked.map((a) => <li key={a.id}><Link to="/app/approvals">{approvalTitle(a)}</Link><span className="quiet">Asked by {a.askedBy}</span></li>)}</ul>
          </Sect>
        )}
        <Sect title="Do these first" action={open.length > 3 && <Go look="plain" small to="/app/plan">See all {open.length} tasks</Go>}>
          {open.length ? <TaskLines ordered tasks={open.slice(0, 3)} ws={ws} today={today} /> : ws.assets.length ? (
            <Empty title="Nothing to do right now">That’s based on what’s recorded here. If you start using something new, add it and this list will tell you what it needs.</Empty>
          ) : (
            <Empty title="Add what your business runs on" action={can.manage && <Go to="/app/accounts/add">Choose your services</Go>}>Tick the services you use and answer four quick questions about each. Your action plan writes itself from there.</Empty>
          )}
        </Sect>

        {(ws.websites.length > 0 || can.manage) && (
          <Sect title={ws.websites.length > 1 ? 'Your websites' : 'Your website'} note={ws.websites.length > 0 && 'What a stranger would find.'} action={ws.websites.length > 0 && can.manage && ws.websites.length < PLANS[ws.business.plan].websites && <Go look="plain" small to="/app/websites">Add another</Go>}>
            {ws.websites.length ? <WebsiteLines /> : <Empty title="Could somebody break into it?" action={<Go to="/app/websites">Check your website</Go>}>Type its address and we’ll look at it from outside, the way a stranger would. Then we’ll look again every day, and tell you when something changes.</Empty>}
          </Sect>
        )}

        <Sect title="Six areas" note="Worked out from what you’ve recorded. Nobody has tested your application unless it says so.">
          <table className="cells">
            <thead><tr><th scope="col">Area</th><th scope="col">Status</th><th scope="col">What it’s based on</th></tr></thead>
            <tbody>{areas.map((a) => (
              <tr key={a.area}>
                <th scope="row">{a.open ? <Link to={`/app/plan?area=${a.area}`}>{AREAS[a.area].label}</Link> : AREAS[a.area].label}</th>
                <td data-label="Status"><StatusLabel tone={a.status}>{STATUS[a.status].label}</StatusLabel></td>
                <td data-label="Based on">{a.note}</td>
              </tr>
            ))}</tbody>
          </table>
        </Sect>

        <Sect title="Coming up" note="The next 60 days">
          {coming.length ? <ul className="lines">{coming.map((c) => <li key={`${c.on}${c.text}`}><Link to={c.to}>{c.text}</Link><span className={c.on < today ? 'late' : 'quiet'}>{formatDay(c.on, 'short')}, {relativeDay(c.on, today).replace(/^on .*/, 'overdue')}</span></li>)}</ul>
            : <p className="quiet">No renewals, last days or reviews. Add renewal dates to your accounts and you’ll be reminded in good time.</p>}
        </Sect>

        {me.user.passkeys === 0 && passkeysWork() && (
          <Sect title="Protect this account too">
            <p>You sign in here with a code sent to your email. A passkey is quicker, and it only works on the real site, so nobody can trick it out of you.</p>
            <div className="row"><Go look="plain" to="/app/settings/sign-in">Add a passkey</Go></div>
          </Sect>
        )}
      </div>
    </>
  );
}
