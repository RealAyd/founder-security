import type { Context } from '../shared/assessment/types.ts';

const BUILT: [Context['builtBy'], string][] = [['me', 'I did, with AI tools'], ['developer', 'A developer or an agency'], ['cofounder', 'My co-founder'], ['not_built', 'It isn’t built yet']];
const PEOPLE: [Context['people'][number], string][] = [['cofounder', 'A co-founder'], ['developer', 'A developer, freelancer or agency'], ['employees', 'Employees']];
const FACTS: [keyof Pick<Context, 'live' | 'payments' | 'mobile'>, string][] = [['live', 'Real customers use it'], ['payments', 'It takes payments'], ['mobile', 'It has a mobile app']];

/** Used by the free checks, by onboarding and in Settings, so the same questions are always asked in the same words. */
export function ContextFields({ value: c, onChange }: { value: Context; onChange: (c: Context) => void }) {
  const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  return (
    <div className="context">
      <fieldset><legend>Who built your application?</legend>{BUILT.map(([v, label]) => <label key={v} className="choice"><input type="radio" name="builtBy" value={v} checked={c.builtBy === v} onChange={() => onChange({ ...c, builtBy: v })} />{label}</label>)}</fieldset>
      <fieldset><legend>Who else works on it, or has done?</legend>{PEOPLE.map(([v, label]) => <label key={v} className="choice"><input type="checkbox" name="people" value={v} checked={c.people.includes(v)} onChange={() => onChange({ ...c, people: toggle(c.people, v) })} />{label}</label>)}<p className="hint">Leave these empty if it’s only you.</p></fieldset>
      <fieldset><legend>Which of these are true?</legend>{FACTS.map(([k, label]) => <label key={k} className="choice"><input type="checkbox" name={k} checked={c[k]} onChange={() => onChange({ ...c, [k]: !c[k] })} />{label}</label>)}</fieldset>
    </div>
  );
}
