import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../ui/icons.tsx';
import { type ApiError, asProblem } from '../api.ts';

/* ---------- Saying what just happened ---------- */

let speak: (text: string) => void = () => {};
/** A short confirmation at the bottom of the screen, also read out by screen readers. */
export const say = (text: string) => speak(text);

export function Announcer() {
  const [said, setSaid] = useState<{ text: string; n: number } | null>(null);
  useEffect(() => {
    let n = 0;
    speak = (text) => setSaid({ text, n: ++n });
    return () => { speak = () => {}; };
  }, []);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 5000);
    return () => clearTimeout(timer);
  }, [said]);
  return <div className="said" role="status">{said && <p key={said.n}><Icon name="tick" />{said.text}</p>}</div>;
}

/* ---------- Doing something that can fail ---------- */

export function useAct() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiError | null>(null);
  const running = useRef(false);
  const act = async (work: () => Promise<unknown>, done?: string): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await work();
      if (done) say(done);
      return true;
    } catch (error) {
      setProblem(asProblem(error));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { act, busy, problem };
}

const WAY_ON: Record<string, [string, string]> = {
  plan_limit: ['/app/settings/billing', 'See what each plan includes'],
  passkey_only: ['/app/settings/sign-in', 'Open your sign-in settings'],
};

/** An explanation of what went wrong, with the way forward when there is one. */
export function Problem({ error }: { error: ApiError | null }) {
  if (!error) return null;
  const way = error.link ? ([error.link, 'Open the record'] as const) : WAY_ON[error.code];
  return <p className={`note ${error.code === 'cancelled' ? '' : 'is-error'}`} role="alert">{error.message}{way && <> <Link to={way[0]}>{way[1]}</Link></>}</p>;
}

/** `label` is for screen readers when several buttons say the same thing. It starts with the words on the button, so that people who press it by voice can. */
type ButtonProps = { children: ReactNode; onClick?: () => void; busy?: boolean; look?: 'main' | 'plain' | 'light' | 'danger' | 'link'; small?: boolean; submit?: boolean; label?: string; pressed?: boolean; expanded?: boolean };
/** Stays focusable while it works, so nobody loses their place, but ignores a second press. */
export function Button({ children, onClick, busy, look = 'main', small, submit, label, pressed, expanded }: ButtonProps) {
  const style = look === 'link' ? 'link' : `button${look === 'main' ? '' : ` is-${look}`}${small ? ' is-small' : ''}`;
  return (
    <button type={submit ? 'submit' : 'button'} className={style} aria-disabled={busy || undefined} aria-label={label} aria-pressed={pressed} aria-expanded={expanded}
      onClick={(e) => { if (busy) e.preventDefault(); else onClick?.(); }}>{children}</button>
  );
}

/** A setting that is saved as soon as it is changed, and goes back to how it was if it can't be. */
export function Toggle({ on, label, hint, save, done }: { on: boolean; label: ReactNode; hint?: ReactNode; save: (on: boolean) => Promise<unknown>; done?: string }) {
  const { act, busy, problem } = useAct();
  const [want, setWant] = useState<boolean | null>(null);
  const change = async (next: boolean) => { setWant(next); await act(() => save(next), done); setWant(null); };
  return (
    <div className="field">
      <label className="choice"><input type="checkbox" checked={want ?? on} aria-disabled={busy || undefined} onChange={(e) => { if (!busy) void change(e.target.checked); }} /><span>{label}</span>{hint && <span className="hint">{hint}</span>}</label>
      <Problem error={problem} />
    </div>
  );
}

/** One button that does one thing on the server, and explains itself if it can't. */
export function ActButton({ work, done, children, ...look }: { work: () => Promise<unknown>; done?: string } & Omit<ButtonProps, 'onClick' | 'busy' | 'submit'>) {
  const { act, busy, problem } = useAct();
  return <><Button {...look} busy={busy} onClick={() => void act(work, done)}>{children}</Button><Problem error={problem} /></>;
}
