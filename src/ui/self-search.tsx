import { type ReactNode, useId, useState } from 'react';
import { plural } from '../shared/dates.ts';
import { type About, type Engine, ENGINES, placeOf, searchesFor } from '../shared/personal/searches.ts';
import { Away } from './away.tsx';
import { CopyButton } from './copy.tsx';

type Change = (about: About) => void;

function Field({ label, hint, children }: { label: string; hint?: string; children: (props: { id: string; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}{children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}</div>;
}

/**
 * Turns a few facts about somebody into searches worth running. We can't tell whose name is being typed, so this never
 * looks anything up. It writes searches that anybody could write, and opening one is up to them.
 */
export function SelfSearch({ about, set }: { about: About; set: Change }) {
  const [engine, setEngine] = useState<Engine>('google');
  const group = useId();
  const searches = searchesFor(about);
  /** None of them has a name, so nothing that's typed can end up in a link. */
  const one = (key: keyof About, autoComplete: string, type = 'text') => (props: object) => <input {...props} className="input" type={type} autoComplete={autoComplete} maxLength={100} value={about[key]} onChange={(e) => set({ ...about, [key]: e.target.value })} />;
  const several = (key: keyof About) => (props: object) => <textarea {...props} className="area is-low" rows={2} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={400} value={about[key]} onChange={(e) => set({ ...about, [key]: e.target.value })} />;
  return (
    <div className="tool">
      <p className="note">This never leaves your screen. We don’t save it, and it isn’t sent to us. When you open a search, the words in it go to that search engine.</p>
      <div className="about">
        <Field label="Your name">{one('name', 'name')}</Field>
        <Field label="Where you work">{one('work', 'organization')}</Field>
        <Field label="Where you live now" hint="A town, or a postcode.">{one('now', 'address-level2')}</Field>
        <Field label="Where you lived five years ago" hint="Or anywhere else you’ve lived.">{one('before', 'off')}</Field>
        <Field label="Your email addresses" hint="One on each line.">{several('emails')}</Field>
        <Field label="Other names you’ve used" hint="One on each line.">{several('others')}</Field>
        <Field label="Usernames you’ve used" hint="One on each line.">{several('usernames')}</Field>
        <Field label="Your phone number" hint="Mobile or landline.">{one('phone', 'tel', 'tel')}</Field>
      </div>
      <p className="sr" role="status">{searches.length ? `${plural(searches.length, 'search', 'searches')} ready below` : ''}</p>
      {searches.length > 0 && (
        <>
          <fieldset className="pick"><legend>Search with</legend>{(Object.keys(ENGINES) as Engine[]).map((e) => <label key={e} className="choice"><input type="radio" name={group} checked={engine === e} onChange={() => setEngine(e)} /><span>{ENGINES[e].name}</span></label>)}</fieldset>
          <ul className="finds">{searches.map((s) => {
            const place = placeOf(s, engine);
            return (
              <li key={s.id}>
                <div><strong>{s.label}</strong><p>{s.look}</p><code>{s.words}</code></div>
                <div className="finds-act"><Away href={place.url} button>{place.name}<span className="sr">: {s.label}</span></Away><CopyButton text={s.words} what={`the words for: ${s.label}`} /></div>
              </li>
            );
          })}</ul>
        </>
      )}
    </div>
  );
}
