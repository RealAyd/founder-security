import { type FormEvent, useId, useState } from 'react';
import { plural } from '../shared/dates.ts';
import { LEVELS } from '../shared/levels.ts';
import { type Breach, howMany, levelOfBreach, PWNED, pwnedPage, taken, whatHappened, whatToDo, when } from '../shared/personal/breaches.ts';
import { companyInput, type CompanyReply } from '../shared/personal/types.ts';
import { Away } from './away.tsx';
import { Icon, StatusLabel } from './icons.tsx';
import { send } from './send.ts';
import { SEVERITY_TONE } from './tones.ts';

/** Their licence asks for this wherever something from their list is shown. */
export const Credit = () => <p className="quiet">Breach data from <Away href={PWNED.url}>{PWNED.name}</Away></p>;

/** What happened at one company, and what to do about it. `yours` when we know their address was in it, and not only that they searched for its name. */
export function BreachBody({ breach: b, yours }: { breach: Breach; yours?: boolean }) {
  const many = howMany(b);
  const known = b.source === 'company' || b.source === 'unnamed';
  return (
    <>
      <p>{whatHappened(b, yours)}</p>
      {b.kinds.length > 0 && <p>{many ? `${many} were in it. ` : ''}Between them, this is what was taken: {taken(b)}.{yours && ' Not all of it has to be about you.'}</p>}
      {yours || known ? (
        <><h3>{yours ? 'What to do' : 'If you had an account there'}</h3><ol>{whatToDo(b).map((s) => <li key={s}>{s}</li>)}</ol></>
      ) : <p>The only way to know whether you’re in it is to look up your email address.</p>}
      {b.quiet && <p>This one’s private, so {PWNED.name} only tells you whether your address was in it once you’ve <Away href={PWNED.tell}>shown them it’s yours</Away>.</p>}
      <p><Away href={pwnedPage(b)}>Read about it on {PWNED.name}</Away></p>
    </>
  );
}

/** For a company somebody remembers signing up to. The answer comes from our own copy of the list, so nobody else hears what was asked. */
export function CompanySearch() {
  const id = useId();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState('');
  const [answer, setAnswer] = useState<(CompanyReply & { to: string }) | null>(null);
  const look = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const read = companyInput.safeParse({ company: typed });
    if (!read.success) { setAnswer(null); setTrouble(read.error.issues[0]!.message); document.getElementById(id)?.focus(); return; }
    setBusy(true); setTrouble('');
    try { setAnswer({ ...await send<CompanyReply>('/api/hacked-companies', read.data), to: read.data.company }); } catch (error) { setAnswer(null); setTrouble((error as Error).message); }
    setBusy(false);
  };
  const none = answer && !answer.companies.length;
  return (
    <div className="tool">
      <form className="ask-one" onSubmit={look} noValidate>
        <label htmlFor={id}>A company, shop or app you’ve signed up to</label>
        {/* It has no name, so what's typed can't end up in a link. */}
        <div><input id={id} className="input" type="text" autoComplete="off" maxLength={80} value={typed} onChange={(e) => setTyped(e.target.value)} aria-invalid={trouble ? true : undefined} aria-describedby={`${id}-trouble`} /><button type="submit" className="button" aria-disabled={busy || undefined}>{busy ? 'Looking' : 'Look it up'}</button></div>
        <p className="error" id={`${id}-trouble`} role="alert" hidden={!trouble}>{trouble}</p>
      </form>
      <p role="status" className={none ? 'note' : 'sr'}>
        {none ? (answer.ready ? `Nothing on the list matches “${answer.to}”. That only means nobody’s reported it. A company can be hacked without knowing, or without saying.` : 'We haven’t been able to fetch the list yet. Try again in a few minutes.')
          : answer ? `${plural(answer.companies.length, 'match', 'matches')} on the list` : ''}
      </p>
      {answer && answer.companies.length > 0 && (
        <div className="founds is-leaks">{answer.companies.map((b, i) => (
          <details key={b.name} className="found" open={i === 0 && answer.companies.length === 1}>
            <summary><StatusLabel tone={SEVERITY_TONE[levelOfBreach(b)]}>{LEVELS[levelOfBreach(b)]}</StatusLabel><span className="found-title">{b.title}, {when(b)}</span><Icon name="down" /></summary>
            <div className="found-body"><BreachBody breach={b} /></div>
          </details>
        ))}</div>
      )}
      <Credit />
    </div>
  );
}
