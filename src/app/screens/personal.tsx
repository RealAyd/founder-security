import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { z } from 'zod';
import { plural } from '../../shared/dates.ts';
import { LEVELS } from '../../shared/levels.ts';
import { email } from '../../shared/model.ts';
import { levelOfBreach, PWNED, when } from '../../shared/personal/breaches.ts';
import { CANT_SEE, PARTS, type Step, views } from '../../shared/personal/parts.ts';
import { type About, NOBODY } from '../../shared/personal/searches.ts';
import { type EmailLeak, GRAVATAR, MOST_EMAILS, type Personal, type PersonalEmail, profileShows, standing, ticksOf, toSortOut } from '../../shared/personal/types.ts';
import { BreachBody, CompanySearch, Credit } from '../../ui/hacked.tsx';
import { Icon, StatusLabel } from '../../ui/icons.tsx';
import { SEVERITY_TONE } from '../../ui/tones.ts';
import { RemovalLetter } from '../../ui/letter.tsx';
import { forgetTicks, readTicks } from '../../ui/saved-personal.ts';
import { SelfSearch } from '../../ui/self-search.tsx';
import { Steps } from '../../ui/steps.tsx';
import { Windows } from '../../ui/windows.tsx';
import { api, get, type Method, type Options } from '../api.ts';
import { ActButton, Problem, Toggle, useAct } from '../parts/act.tsx';
import { CodeForm } from '../parts/code.tsx';
import { AskFirst } from '../parts/dialog.tsx';
import { FormBox, TextField, useForm } from '../parts/form.tsx';
import { Away, CantLoad, Loading, Page, Sect } from '../parts/page.tsx';
import { DialogButton, When } from '../parts/records.tsx';
import { type Me, useMe } from '../session.tsx';

/*
 * This page belongs to a person and not to a business. It has to work for somebody who hasn't got one,
 * so nothing here may use useInside().
 */

const KEY = ['personal'];
type Change = (method: Method, path: string, body?: unknown, options?: Options) => Promise<unknown>;

function usePersonal() {
  const client = useQueryClient();
  const { data, error, refetch } = useQuery({ queryKey: KEY, queryFn: () => get<Personal>('/me/personal') });
  const keep = (p: Personal) => {
    client.setQueryData(KEY, p);
    // The number beside this page's name in the menu.
    client.setQueryData<Me>(['me'], (me) => me && { ...me, leaks: toSortOut(p) });
  };
  /** Every change gives back the whole page, except the one that sends a code and has nothing to show yet. */
  const change: Change = async (method, path, body, options) => {
    const said = await api<Personal | { sent: boolean; personal: Personal | null }>(method, `/me/personal${path}`, body, options);
    if ('sent' in said) { if (said.personal) keep(said.personal); } else keep(said);
    return said;
  };
  return { data, error, refetch, change };
}

export function PersonalCheck() {
  const me = useMe().data;
  const { data, error, refetch, change } = usePersonal();
  if (error && !data) return <CantLoad error={error} retry={refetch} />;
  return me && data ? <Check me={me} p={data} change={change} /> : <Loading />;
}

function Check({ me, p, change }: { me: Me; p: Personal; change: Change }) {
  // Only ever here, on the screen. It isn't saved, and it isn't sent to us.
  const [about, setAbout] = useState<About>({ ...NOBODY, name: me.user.name });
  const { ticks, tick, problem } = useTicks(p, change);
  const all = views(ticks, toSortOut(p));
  const tool = (s: Step) => (s.tool === 'companies' ? <CompanySearch /> : s.tool === 'searches' ? <SelfSearch about={about} set={setAbout} /> : s.tool === 'letter' ? <RemovalLetter name={about.name} /> : null);
  const [first, ...others] = PARTS;
  return (
    <Page title="Personal check" intro={<p>Seven windows into your life online, and how to draw the curtains on each one. Nobody you work with can see this page, and it isn’t shown to our staff.</p>}>
      <BringTicks change={change} />
      <Windows views={all} />
      <Problem error={problem} />
      <Sect id={first!.id} title={first!.title} note={first!.intro}>
        {me.features.leaks ? <Addresses me={me} p={p} change={change} /> : <p className="note">We can’t look addresses up for you yet. Until we can, look yours up on {PWNED.name} and tick it off here.</p>}
        <Steps part={first!} ticks={ticks} tick={tick} tool={tool} without={me.features.leaks ? ['leaks'] : []} open={me.features.leaks ? undefined : 'leaks'} />
      </Sect>
      {others.map((part) => <Sect key={part.id} id={part.id} title={part.title} note={part.intro}><Steps part={part} ticks={ticks} tick={tick} tool={tool} /></Sect>)}
      <Sect title="What this can’t show you">
        <p>Nobody can see the whole of the internet, and nor can we. This won’t tell you about:</p>
        <ul className="plain-list">{CANT_SEE.map((c) => <li key={c}>{c}</li>)}</ul>
      </Sect>
    </Page>
  );
}

/** Shows a tick straight away. They're saved one after another, so an older answer can't undo a newer one. */
function useTicks(p: Personal, change: Change) {
  const { act, problem } = useAct();
  const [want, setWant] = useState<Record<string, boolean>>({});
  const queue = useRef<string[]>([]);
  const wanted = useRef<Record<string, boolean>>({});
  const ticks = { ...ticksOf(p) };
  for (const [id, done] of Object.entries(want)) if (done) ticks[id] ??= new Date().toISOString(); else delete ticks[id];
  const tick = async (id: string, done: boolean) => {
    wanted.current[id] = done;
    setWant({ ...wanted.current });
    queue.current.push(id);
    if (queue.current.length > 1) return;
    await act(async () => {
      try {
        while (queue.current.length) {
          const next = queue.current[0]!;
          const to = wanted.current[next];
          if (to !== undefined) await change('POST', '/steps', { steps: [next], done: to });
          queue.current.shift();
          if (!queue.current.includes(next)) delete wanted.current[next];
        }
      } finally { queue.current = []; wanted.current = {}; setWant({}); }
    });
  };
  return { ticks, tick: (id: string, done: boolean) => void tick(id, done), problem };
}

/** What they ticked before they had an account is in this browser. It stays there unless they say so. */
function BringTicks({ change }: { change: Change }) {
  const [saved, setSaved] = useState(() => Object.keys(readTicks()));
  if (!saved.length) return null;
  return (
    <div className="note is-good stack">
      <p>You ticked {plural(saved.length, 'step')} in this browser before you signed in. Add {saved.length === 1 ? 'it' : 'them'} to your account, and we’ll clear {saved.length === 1 ? 'it' : 'them'} from here.</p>
      <ActButton small done="Added to your account" work={async () => { await change('POST', '/steps', { steps: saved, done: true }); forgetTicks(); setSaved([]); }}>Add to my account</ActButton>
    </div>
  );
}

/* ---------- Email addresses ---------- */

const WHERE_IT_GOES = `The address goes to ${PWNED.name}, which keeps a list of what’s been stolen from hacked companies. A scrambled form of it goes to Gravatar, which many websites use for profile pictures. We look again about once a week, until you take it off.`;

function Addresses({ me, p, change }: { me: Me; p: Personal; change: Change }) {
  const own = p.emails.some((e) => e.email === me.user.email);
  return (
    <>
      {p.emails.map((e) => <Address key={e.id} e={e} change={change} />)}
      {!own && p.emails.length < MOST_EMAILS && (
        <div className="stack">
          <h3>{p.emails.length ? 'The address you sign in with' : 'See which hacked companies had your address'}</h3>
          <p>{WHERE_IT_GOES}</p>
          <ActButton done="Looked it up" work={() => change('POST', '/emails', { email: me.user.email })}>Look up {me.user.email}</ActButton>
        </div>
      )}
      <div className="stack">
        {p.emails.length < MOST_EMAILS
          ? <div className="row"><DialogButton small look="plain" label={p.emails.length ? 'Add another address' : 'Look up a different address'} title="Add an address">{(close) => <AddAddress change={change} close={close} />}</DialogButton><span className="quiet">You can have {MOST_EMAILS}. Old ones are worth looking up too.</span></div>
          : <p className="quiet">That’s all {MOST_EMAILS} addresses. To look up another, take one off.</p>}
        {p.emails.length > 0 && <Toggle on={p.news} label="Email me when something new turns up" hint="It only asks you to sign in. It never says which address, or which company." done="Saved" save={(news) => change('PATCH', '', { news })} />}
        {p.emails.length > 0 && <p className="quiet">Some private kinds of website are left out of this. {PWNED.name} <Away href={PWNED.tell}>tells you about those itself</Away>, once you’ve shown it that the address is yours.</p>}
        <Credit />
      </div>
    </>
  );
}

function Address({ e, change }: { e: PersonalEmail; change: Change }) {
  const { tone, words, more } = standing(e);
  return (
    <div className="mailbox">
      <div className="mailbox-top"><h3 className="own">{e.email}</h3><StatusLabel tone={tone}>{words}</StatusLabel></div>
      <p>{more}{e.checkedAt && <> <span className="quiet">Looked up <When at={e.checkedAt} />.</span></>}</p>
      {e.leaks.length > 0 && <div className="founds is-leaks">{e.leaks.map((l) => <Leak key={l.id} l={l} change={change} />)}</div>}
      {e.profile && (
        <div className="note stack">
          <p>Anybody who knows this address can also see {profileShows(e.profile)} on Gravatar, which many websites use for profile pictures.</p>
          <p className="quiet">Hiding something there only takes it off the page, and it can still be fetched. Remove it, or close the account.</p>
          <ul className="aways"><li><Away href={e.profile.url}>See what it shows</Away></li><li><Away href={GRAVATAR.edit}>Change it</Away></li><li><Away href={GRAVATAR.close}>Close the account</Away></li></ul>
        </div>
      )}
      <div className="row">
        <ActButton look="plain" small label={`Look again: ${e.email}`} done="Looked again" work={() => change('POST', `/emails/${e.id}/check`)}>Look again</ActButton>
        <AskFirst label={<>Take it off<span className="sr">: {e.email}</span></>} title="Take this address off?" confirm="Take it off" done="Taken off" work={() => change('DELETE', `/emails/${e.id}`)}><p>We’ll stop looking up {e.email}, and delete what we found about it.</p></AskFirst>
      </div>
    </div>
  );
}

function Leak({ l, change }: { l: EmailLeak; change: Change }) {
  const [tone, words] = l.doneAt ? ['good', 'Sorted'] as const : [SEVERITY_TONE[levelOfBreach(l.breach)], LEVELS[levelOfBreach(l.breach)]] as const;
  return (
    <details className="found">
      <summary><StatusLabel tone={tone}>{words}</StatusLabel><span className="found-title">{l.breach.title}, {when(l.breach)}</span><Icon name="down" /></summary>
      <div className="found-body">
        <BreachBody breach={l.breach} yours />
        <ActButton small look={l.doneAt ? 'plain' : 'main'} label={`${l.doneAt ? 'Not sorted after all' : 'Mark as sorted'}: ${l.breach.title}`} done={l.doneAt ? 'Put back' : 'Marked as sorted'} work={() => change('POST', `/leaks/${l.id}`, { done: !l.doneAt })}>{l.doneAt ? 'Not sorted after all' : 'Mark as sorted'}</ActButton>
      </div>
    </details>
  );
}

/** An address can only be added by somebody who can read its email. Otherwise this would be a way to look into other people. */
function AddAddress({ change, close }: { change: Change; close: () => void }) {
  const [sentTo, setSentTo] = useState('');
  const form = useForm(z.object({ email }), { email: '' }, async (v) => {
    const { sent } = await change('POST', '/emails', v) as { sent: boolean };
    if (sent) setSentTo(v.email); else close();
  });
  if (sentTo) return <CodeForm sentTo={sentTo} button="Look it up" again={() => change('POST', '/emails', { email: sentTo })} check={async (code) => { await change('POST', '/emails/verify', { code }, { mayContainCodes: true }); close(); }} />;
  return (
    <FormBox form={form} button="Send a code there" working="Sending" cancel={close}>
      <p>We’ll send a code to the address first. It has to be yours, so that nobody can use this to look into somebody else.</p>
      <TextField form={form} name="email" label="Email address" type="email" autoComplete="email" />
      <p className="quiet">{WHERE_IT_GOES}</p>
    </FormBox>
  );
}
