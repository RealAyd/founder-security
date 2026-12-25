import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { z } from 'zod';
import { findSecrets, findSecretsIn, secretMessage } from '../../shared/secret-guard.ts';
import type { ApiError } from '../api.ts';
import { asProblem } from '../api.ts';
import { Button, Problem, say } from './act.tsx';

export type Form<V> = {
  values: V;
  errors: Partial<Record<string, string>>;
  busy: boolean;
  problem: ApiError | null;
  set: <K extends keyof V>(key: K, value: V[K]) => void;
  submit: (e: FormEvent) => void;
  /** Goes up each time a check fails, so focus can move to the first field that needs attention. */
  failed: number;
};

/**
 * Checks a form with the same rules the server uses. A password or key is caught
 * as it is typed or pasted, next to the field it is in, and is never sent. Only the
 * sign-in forms, where a code is the whole point, may switch that off.
 */
export function useForm<S extends z.ZodType>(schema: S, initial: z.input<S>, save: (value: z.output<S>) => Promise<unknown>, done?: string, mayContainCodes = false): Form<z.input<S>> {
  type V = z.input<S>;
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<Form<V>['errors']>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiError | null>(null);
  const [failed, setFailed] = useState(0);
  const running = useRef(false);

  const fail = (found: Form<V>['errors']) => { setErrors(found); setFailed((n) => n + 1); };
  return {
    values, errors, busy, problem, failed,
    set: (key, value) => {
      setValues((v) => ({ ...(v as object), [key]: value }) as V);
      const secret = typeof value === 'string' && !mayContainCodes ? findSecrets(value) : [];
      setErrors((e) => ({ ...e, [key as string]: secret.length ? secretMessage(secret) : undefined }));
    },
    submit: async (e) => {
      e.preventDefault();
      if (running.current) return;
      setProblem(null);
      const found: Form<V>['errors'] = {};
      if (!mayContainCodes) for (const [key, value] of Object.entries(values as object)) { const secret = findSecretsIn(value); if (secret.length) found[key] = secretMessage(secret); }
      const parsed = schema.safeParse(values);
      if (!parsed.success) for (const issue of parsed.error.issues) found[String(issue.path[0] ?? 'form')] ??= issue.message;
      if (!parsed.success || Object.keys(found).length) return fail(found);
      running.current = true;
      setBusy(true);
      setErrors({});
      try {
        await save(parsed.data);
        if (done) say(done);
      } catch (error) {
        const p = asProblem(error);
        if (Object.keys(p.fields).length) fail(Object.fromEntries(Object.entries(p.fields).map(([k, v]) => [k.split('.')[0]!, v]))); else setProblem(p);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
  };
}

export function FormBox<V>({ form, button, working = 'Saving', look, cancel, children, extra }: { form: Form<V>; button: string; working?: string; look?: 'main' | 'danger'; cancel?: () => void; children: ReactNode; extra?: ReactNode }) {
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => { if (form.failed) box.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-wrong] input')?.focus(); }, [form.failed]);
  const general = form.errors.form;
  return (
    <form ref={box} className="form" noValidate onSubmit={form.submit}>
      {children}
      {general && <p className="note is-error" role="alert">{general}</p>}
      <Problem error={form.problem} />
      <div className="row"><Button submit look={look} busy={form.busy}>{form.busy ? working : button}</Button>{cancel && <Button look="plain" onClick={cancel}>Cancel</Button>}{extra}</div>
    </form>
  );
}

/* ---------- Fields ---------- */

type Base<V> = { form: Form<V>; name: keyof V & string; label: ReactNode; hint?: ReactNode };

function useField<V>({ form, name, hint }: Base<V>) {
  const id = useId();
  const error = form.errors[name];
  return { id, error, value: form.values[name] as unknown, aria: { 'aria-invalid': error ? true : undefined, 'aria-describedby': [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined } };
}
const Around = ({ id, label, hint, error, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; children: ReactNode }) => (
  <div className="field">
    <label htmlFor={id}>{label}</label>
    {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
    {children}
    {error && <p className="error" id={`${id}-error`}>{error}</p>}
  </div>
);

export function TextField<V>(props: Base<V> & { type?: 'text' | 'email' | 'url' | 'tel' | 'datetime-local'; autoComplete?: string; inputMode?: 'numeric' | 'decimal'; short?: boolean; placeholder?: string }) {
  const f = useField(props);
  return (
    <Around {...props} id={f.id} error={f.error}>
      <input id={f.id} className={`input${props.short ? ' is-short' : ''}`} type={props.type ?? 'text'} name={props.name} value={String(f.value ?? '')} autoComplete={props.autoComplete ?? 'off'} inputMode={props.inputMode} placeholder={props.placeholder}
        onChange={(e) => props.form.set(props.name, e.target.value as V[typeof props.name])} {...f.aria} />
    </Around>
  );
}
export function AreaField<V>(props: Base<V> & { rows?: number }) {
  const f = useField(props);
  return <Around {...props} id={f.id} error={f.error}><textarea id={f.id} className="area" name={props.name} rows={props.rows ?? 3} value={String(f.value ?? '')} onChange={(e) => props.form.set(props.name, e.target.value as V[typeof props.name])} {...f.aria} /></Around>;
}
/** An empty date is stored as "none", not as an empty piece of text. */
export function DateField<V>(props: Base<V> & { max?: string; min?: string }) {
  const f = useField(props);
  return <Around {...props} id={f.id} error={f.error}><input id={f.id} className="input is-short" type="date" name={props.name} min={props.min} max={props.max} value={String(f.value ?? '')} onChange={(e) => props.form.set(props.name, (e.target.value || null) as V[typeof props.name])} {...f.aria} /></Around>;
}
export type Options = readonly (readonly [value: string, label: string])[];
export const optionsOf = (labels: Record<string, string | { label: string }>): Options => Object.entries(labels).map(([k, v]) => [k, typeof v === 'string' ? v : v.label] as const);

export function SelectField<V>(props: Base<V> & { options: Options; empty?: string; after?: ReactNode }) {
  const f = useField(props);
  return (
    <Around {...props} id={f.id} error={f.error}>
      <select id={f.id} className="select" name={props.name} value={String(f.value ?? '')} onChange={(e) => props.form.set(props.name, (e.target.value || null) as V[typeof props.name])} {...f.aria}>
        {props.empty !== undefined && <option value="">{props.empty}</option>}
        {props.options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
      {props.after}
    </Around>
  );
}
/** A few choices that are easier to compare side by side than inside a menu. */
export function ChoiceField<V>(props: Base<V> & { options: readonly (readonly [value: string, label: ReactNode, hint?: ReactNode])[]; inline?: boolean }) {
  const f = useField(props);
  return (
    <fieldset className={`choices${props.inline ? ' is-inline' : ''}`} data-wrong={f.error ? '' : undefined} aria-describedby={f.aria['aria-describedby']}>
      <legend>{props.label}</legend>
      {props.hint && <p className="hint" id={`${f.id}-hint`}>{props.hint}</p>}
      {props.options.map(([v, label, hint]) => <label key={v} className="choice"><input type="radio" name={`${f.id}-${props.name}`} value={v} checked={f.value === v} onChange={() => props.form.set(props.name, v as V[typeof props.name])} /><span>{label}</span>{hint && <span className="hint">{hint}</span>}</label>)}
      {f.error && <p className="error" id={`${f.id}-error`}>{f.error}</p>}
    </fieldset>
  );
}
export function ChecksField<V>(props: Base<V> & { options: readonly (readonly [value: string, label: ReactNode, hint?: ReactNode])[]; columns?: boolean }) {
  const f = useField(props);
  const chosen = (f.value ?? []) as string[];
  return (
    <fieldset className={`choices${props.columns ? ' is-columns' : ''}`} data-wrong={f.error ? '' : undefined} aria-describedby={f.aria['aria-describedby']}>
      <legend>{props.label}</legend>
      {props.hint && <p className="hint" id={`${f.id}-hint`}>{props.hint}</p>}
      <div className="choices-in">{props.options.map(([v, label, hint]) => <label key={v} className="choice"><input type="checkbox" value={v} checked={chosen.includes(v)} onChange={() => props.form.set(props.name, (chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v]) as V[typeof props.name])} /><span>{label}</span>{hint && <span className="hint">{hint}</span>}</label>)}</div>
      {f.error && <p className="error" id={`${f.id}-error`}>{f.error}</p>}
    </fieldset>
  );
}
export function CheckField<V>(props: Base<V>) {
  const f = useField(props);
  return (
    <div className="field">
      <label className="choice"><input type="checkbox" checked={Boolean(f.value)} onChange={(e) => props.form.set(props.name, e.target.checked as V[typeof props.name])} {...f.aria} /><span>{props.label}</span>{props.hint && <span className="hint" id={`${f.id}-hint`}>{props.hint}</span>}</label>
      {f.error && <p className="error" id={`${f.id}-error`}>{f.error}</p>}
    </div>
  );
}
