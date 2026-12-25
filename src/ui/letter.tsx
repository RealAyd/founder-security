import { type FormEvent, useId, useRef, useState } from 'react';
import { type Letter, missing, removalLetter, type Shown, SHOWN } from '../shared/personal/letter.ts';
import { CopyBox } from './copy.tsx';

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Writes to a website that shows something about somebody. Nothing they type is saved or sent to us. They send the letter themselves. */
export function RemovalLetter({ name }: { /** What they've already told the page. */ name: string }) {
  const id = useId();
  const [typed, setTyped] = useState<Omit<Letter, 'name'> & { name: string | null }>({ name: null, page: '', shown: [] });
  /** The button's been pressed. Until then nobody's told what's missing, and no letter appears by itself. */
  const [asked, setAsked] = useState(false);
  const [written, setWritten] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const letter: Letter = { ...typed, name: typed.name ?? name };
  const gaps = missing(letter);
  const complete = !Object.keys(gaps).length;
  const ready = written && complete;
  const wrong = asked ? gaps : {};
  const write = (e: FormEvent) => {
    e.preventDefault();
    setAsked(true);
    setWritten(complete);
    if (!complete) requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-wrong] input')?.focus());
    else requestAnimationFrame(() => done.current?.focus());
  };
  /** Each page needs a letter of its own. Their name stays. */
  const another = () => { setAsked(false); setWritten(false); setTyped({ ...typed, page: '', shown: [] }); form.current?.querySelector('input')?.focus(); };
  const { subject, text } = removalLetter(letter);
  return (
    <div className="tool">
      <form ref={form} className="letter" onSubmit={write} noValidate>
        <div className="field">
          <label htmlFor={`${id}-page`}>The page that shows it</label>
          <p className="hint" id={`${id}-page-hint`}>Copy its address from the top of your browser.</p>
          <input id={`${id}-page`} className="input" type="url" autoComplete="off" maxLength={1000} value={typed.page} onChange={(e) => setTyped({ ...typed, page: e.target.value })} aria-invalid={wrong.page ? true : undefined} aria-describedby={`${id}-page-hint ${id}-page-wrong`} />
          <p className="error" id={`${id}-page-wrong`} hidden={!wrong.page}>{wrong.page}</p>
        </div>
        <fieldset className="pick" data-wrong={wrong.shown ? '' : undefined} aria-describedby={`${id}-shown-wrong`}>
          <legend>What it shows</legend>
          {(Object.keys(SHOWN) as Shown[]).map((s) => <label key={s} className="choice"><input type="checkbox" checked={typed.shown.includes(s)} onChange={(e) => setTyped({ ...typed, shown: e.target.checked ? [...typed.shown, s] : typed.shown.filter((x) => x !== s) })} /><span>{capital(SHOWN[s])}</span></label>)}
          <p className="error" id={`${id}-shown-wrong`} hidden={!wrong.shown}>{wrong.shown}</p>
        </fieldset>
        <div className="field">
          <label htmlFor={`${id}-name`}>Your name, as it’s shown there</label>
          <input id={`${id}-name`} className="input" type="text" autoComplete="name" maxLength={100} value={letter.name} onChange={(e) => setTyped({ ...typed, name: e.target.value })} aria-invalid={wrong.name ? true : undefined} aria-describedby={`${id}-name-wrong`} />
          <p className="error" id={`${id}-name-wrong`} hidden={!wrong.name}>{wrong.name}</p>
        </div>
        {!ready && <div className="row"><button type="submit" className="button">Write the letter</button></div>}
      </form>
      {ready && (
        <div className="letter-done">
          <h3 ref={done} tabIndex={-1}>Your letter</h3>
          <div className="labelled"><strong>Subject</strong><CopyBox text={subject} what="the subject" /></div>
          <div className="labelled"><strong>Message</strong><CopyBox text={text} what="the message" /></div>
          <div className="row">
            <a className="button is-plain is-small" href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replaceAll('\n', '\r\n'))}`}>Open it in my email</a>
            <button type="button" className="link" onClick={another}>Write another</button>
          </div>
          <p className="quiet">Keep a note of the day you send it. If a month goes by without an answer, you can complain to the UK’s data protection regulator.</p>
        </div>
      )}
    </div>
  );
}
