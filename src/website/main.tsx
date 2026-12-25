import '../styles/site.css';
import { type FormEvent, StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { plainHost, readAddress } from '../shared/watch/address.ts';
import type { Clue } from '../shared/watch/proof.ts';
import { PUBLIC_STEPS, type StepId, type StepResult } from '../shared/watch/types.ts';
import { forgetWebsite, newCheck, readWebsite, type SavedWebsite, saveWebsite } from '../ui/saved-website.ts';
import { Refused, send } from '../ui/send.ts';
import { Results } from './results.tsx';
import { AddressForm, StartScreen } from './start.tsx';

type Reply = { domain: string; borrowed: boolean; code: string; proof: 'dns' | 'page' | null; result: StepResult; sealed: string | null };

/** Side by side where they don't need each other. Reading the code has to come before asking the database it leads to. */
const PUBLIC: StepId[][] = PUBLIC_STEPS.map((s) => [s]);
const DEEPER: StepId[][] = [['doors', 'scripts', 'data', 'links'], ['addresses']];
/** The address was the trouble, so there's nothing to show for it. */
const NOT_THIS_ONE = ['not_a_website', 'nothing_there', 'ourselves', 'invalid'];

function App({ typed, asked }: { typed: string; asked: string }) {
  const [check, setCheck] = useState<SavedWebsite | null>(readWebsite);
  const [trying, setTrying] = useState<StepId[]>([]);
  const [trouble, setTrouble] = useState('');
  const [address, setAddress] = useState({ start: typed || asked, problem: '' });
  const latest = useRef(check);
  const page = useRef<HTMLDivElement>(null);
  const begun = useRef(false);

  const keep = (c: SavedWebsite | null) => { latest.current = c; setCheck(c); if (c) saveWebsite(c); else forgetWebsite(); };
  const top = () => { window.scrollTo({ top: 0 }); requestAnimationFrame(() => page.current?.querySelector('h1')?.focus({ preventScroll: true })); };

  const run = async (lanes: StepId[][], begin: SavedWebsite) => {
    const { host, visitor } = begin;
    let stopped: Refused | null = null;
    setTrouble('');
    keep(begin);
    top();
    await Promise.all(lanes.map(async (lane) => {
      let sealed: string | null = null;
      for (const step of lane) {
        if (stopped) return;
        setTrying((t) => [...t, step]);
        try {
          const reply: Reply = await send<Reply>('/api/website-check', { address: host, visitor, step, ...(sealed ? { sealed } : {}) });
          sealed = reply.sealed ?? sealed;
          const c = latest.current!;
          keep({ ...c, domain: reply.domain, borrowed: reply.borrowed, code: reply.code, proof: reply.proof ?? c.proof, steps: { ...c.steps, [step]: reply.result } });
        } catch (error) {
          const no = error as Refused;
          const c = latest.current!;
          // One door can stay shut to us without that being the end of it.
          if (no.code === 'whole_domain') keep({ ...c, steps: { ...c.steps, [step]: { step, outcome: 'couldnt', problems: [], checked: [], notes: [no.message], found: [], facts: {} } } });
          else stopped = no;
          if (no.code === 'not_proved') keep({ ...c, proof: null });
        } finally { setTrying((t) => t.filter((s) => s !== step)); }
      }
    }));
    const no = stopped as Refused | null;
    if (no && NOT_THIS_ONE.includes(no.code)) { keep(null); setAddress({ start: host, problem: no.message }); } else if (no) setTrouble(no.message);
  };

  const start = (words: string) => {
    const read = readAddress(words);
    if ('problem' in read) { setAddress({ start: words, problem: read.problem }); return; }
    setAddress({ start: read.host, problem: '' });
    void run(PUBLIC, newCheck(read.host));
  };
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); start(e.currentTarget.querySelector('input')!.value); };

  /** Goes on to the deeper checks as soon as the code is there. */
  const look = async (): Promise<Clue | null> => {
    const c = latest.current!;
    const { proof, clue } = await send<{ proof: 'dns' | 'page' | null; clue: Clue }>('/api/website-check/proof', { address: c.host, visitor: c.visitor });
    if (!proof) return clue;
    void run(DEEPER, { ...c, proof });
    return null;
  };
  const again = () => { const c = latest.current!; void run(c.proof ? [...PUBLIC, ...DEEPER] : PUBLIC, { ...c, at: new Date().toISOString(), steps: {} }); };
  const instead = (host: string) => { setTrouble(''); start(host); };
  const change = (words = '') => { setTrouble(''); keep(null); setAddress({ start: words, problem: '' }); top(); };

  // Arriving from the box on the home page, they've already typed it.
  useEffect(() => {
    if (!asked || begun.current) return;
    begun.current = true;
    history.replaceState(null, '', location.pathname);
    const read = readAddress(asked);
    if (!check || !('host' in read) || read.host !== plainHost(check.host)) start(asked);
  });
  // A message about the address belongs next to the address.
  useEffect(() => { if (address.problem) page.current?.querySelector('input')?.focus(); }, [address]);

  return (
    <div ref={page}>
      {check ? <Results check={check} trying={trying} trouble={trouble} look={look} again={again} instead={instead} change={change} />
        : <StartScreen form={<AddressForm key={address.start} start={address.start} problem={address.problem} onSubmit={submit} />} />}
    </div>
  );
}

const root = document.getElementById('website')!;
const box = root.querySelector('input');
const wasTyping = document.activeElement === box;
let asked = '';
try { asked = decodeURIComponent(location.hash.slice(1)); } catch { /* somebody's half a link */ }
createRoot(root).render(<StrictMode><App typed={box?.value ?? ''} asked={asked} /></StrictMode>);
if (wasTyping) requestAnimationFrame(() => root.querySelector('input')?.focus());
