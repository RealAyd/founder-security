import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { z } from 'zod';
import { type AssistantAnswer, type AssistantView, answerIntent, assistantView, INTENTS, type IntentId, type Passage, readReply, REF_PATTERN } from '../../shared/assistant.ts';
import { ASSISTANT_DAILY } from '../../shared/plans.ts';
import { Icon } from '../../ui/icons.tsx';
import { open } from '../api.ts';
import { Button } from '../parts/act.tsx';
import { AreaField, type Form, FormBox, useForm } from '../parts/form.tsx';
import { Page, Sect } from '../parts/page.tsx';
import { TaskLines } from '../parts/task.tsx';
import { useInside } from '../session.tsx';

export function Assistant() {
  const { ws, today } = useInside();
  const [chosen, setChosen] = useState<IntentId | null>(null);
  return (
    <Page title="Assistant" intro={<p>Ask about what you’ve recorded, and it will explain what it means and what to do next. It can’t see a password, change anything or act on your behalf.</p>}>
      <Sect title="Common questions" note="Answered straight from your records. No AI is involved, and nothing leaves this page.">
        <ul className="tasks">{INTENTS.map(({ id, ask }) => (
          <li key={id}>
            <h3><button type="button" className="unfold" aria-expanded={chosen === id} onClick={() => setChosen(chosen === id ? null : id)}>{ask}<Icon name="down" /></button></h3>
            {chosen === id && <Worked answer={answerIntent(id, ws, today)} />}
          </li>
        ))}</ul>
      </Sect>
      <OwnQuestions />
    </Page>
  );
}

function Worked({ answer: a }: { answer: AssistantAnswer }) {
  const { ws, today } = useInside();
  const tasks = a.taskIds.flatMap((id) => ws.tasks.find((t) => t.id === id) ?? []);
  return (
    <div className="stack unfolded">
      {a.text.map((t) => <p key={t}>{t}</p>)}
      {a.items.length > 0 && <ul className="plain-list">{a.items.map((x) => <li key={x}>{x}</li>)}</ul>}
      {a.checks && <ul className="checklist">{a.checks.map((x) => <li key={x.text} className={x.done ? 'is-done' : undefined}><span className="box" aria-hidden="true" />{x.text}<span className="sr">{x.done ? ' (done)' : ' (to do)'}</span></li>)}</ul>}
      {tasks.length > 0 && <TaskLines tasks={tasks} ws={ws} today={today} />}
      {a.links.length > 0 && <div className="row">{a.links.map((l) => (l.to.startsWith('/app') ? <Link key={l.to} to={l.to}>{l.label}</Link> : <a key={l.to} href={l.to}>{l.label}</a>))}</div>}
    </div>
  );
}

/* ---------- Their own questions, answered by AI ---------- */

type Refs = AssistantView['refs'];
type End = 'done' | 'cut' | 'declined' | 'failed';
type Line = { type: 'refs'; refs: Refs } | { type: 'text'; text: string } | { type: 'end'; reason: End };
type Turn = { n: number; ask: string; reply: string; refs: Refs; state: 'writing' | 'stopped' | End };

const AFTER: Partial<Record<Turn['state'], string>> = {
  stopped: 'You stopped this answer.',
  cut: 'This answer was cut short. Try asking about one thing at a time.',
  declined: 'The AI wouldn’t answer that one. Try asking it another way, or use a common question above.',
  failed: 'The answer didn’t arrive. That’s a problem on our side, so try again in a minute.',
};
const askInput = z.object({ ask: z.string().trim().min(3, 'Type a question.').max(2000, 'Keep your question under 2,000 characters.') });

function OwnQuestions() {
  const { ws, me, today, can } = useInside();
  const [turns, setTurns] = useState<Turn[]>([]);
  const reader = useRef<ReadableStreamDefaultReader<string> | null>(null);
  const last = useRef<HTMLLIElement>(null);
  useEffect(() => () => { void reader.current?.cancel(); }, []);
  useEffect(() => { if (turns.length) last.current?.scrollIntoView({ block: 'nearest' }); }, [turns.length]);

  const form: Form<{ ask: string }> = useForm(askInput, { ask: '' }, async ({ ask }) => {
    // A label such as A3 has to mean the same account all the way through. If the records have changed since, earlier answers are left out.
    const refs = JSON.stringify(assistantView(ws, today, ws.business.assistantServices).refs);
    const before = turns.filter((t) => t.reply && t.state !== 'failed' && t.state !== 'declined' && JSON.stringify(t.refs) === refs).slice(-5);
    const messages = [...before.flatMap((t) => [{ role: 'user', text: t.ask }, { role: 'assistant', text: t.reply }]), { role: 'user', text: ask }];
    const res = await open('POST', `/b/${ws.business.id}/assistant`, { messages });

    const n = (turns.at(-1)?.n ?? 0) + 1;
    const edit = (make: (t: Turn) => Partial<Turn>) => setTurns((all) => all.map((t) => (t.n === n ? { ...t, ...make(t) } : t)));
    setTurns((all) => [...all, { n, ask, reply: '', refs: {}, state: 'writing' }]);
    form.set('ask', '');
    let ended = false;
    let rest = '';
    try {
      reader.current = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { value, done } = await reader.current.read();
        if (done) break;
        const parts = (rest + value).split('\n');
        rest = parts.pop()!;
        for (const part of parts.filter(Boolean)) {
          const line = JSON.parse(part) as Line;
          if (line.type === 'refs') edit(() => ({ refs: line.refs }));
          else if (line.type === 'text') edit((t) => ({ reply: t.reply + line.text }));
          else { ended = true; edit((t) => ({ state: t.state === 'writing' ? line.reason : t.state })); }
        }
      }
    } catch { /* the connection dropped, which the line below puts on screen */ }
    if (!ended) edit((t) => (t.state === 'writing' ? { state: 'failed' } : {}));
  });
  const stop = () => { setTurns((all) => all.map((t) => (t.state === 'writing' ? { ...t, state: 'stopped' } : t))); void reader.current?.cancel(); };

  if (!me.features.assistant) return <Sect title="Your own questions"><p className="quiet">Typed questions aren’t switched on yet. The common questions above always work.</p></Sect>;
  return (
    <Sect title="Your own questions" note={`Answered by AI. Up to ${ASSISTANT_DAILY[ws.business.plan]} a day.`}>
      {turns.length > 0 && (
        <ol className="talk" aria-live="polite" aria-busy={form.busy}>{turns.map((t, i) => (
          <li key={t.n} ref={i === turns.length - 1 ? last : undefined}>
            <h3>{t.ask}</h3>
            {t.reply ? readReply(t.reply).map((p, k) => <Said key={k} passage={p} refs={t.refs} />) : t.state === 'writing' && <p className="quiet">Thinking…</p>}
            {AFTER[t.state] && <p className="quiet">{AFTER[t.state]}</p>}
          </li>
        ))}</ol>
      )}
      <FormBox form={form} button="Ask" working="Answering" extra={form.busy ? <Button look="link" onClick={stop}>Stop</Button> : turns.length > 0 && <Button look="link" onClick={() => setTurns([])}>Clear these answers</Button>}>
        <AreaField form={form} name="ask" rows={3} label={turns.length ? 'Ask something else' : 'Your question'} hint="Never include a password, key or code, or anything about your customers." />
      </FormBox>
      <div className="folds"><details>
        <summary>What gets sent, and to whom<Icon name="down" /></summary>
        <div className="stack">
          <p>Your question goes to Claude, an AI model made by Anthropic, with a summary of your records: what kinds of account you have, whether two-step sign-in is on, and what’s on your plan.</p>
          <p>Names, email addresses, notes and web addresses are left out. The AI sees labels like A1 and P2, and your browser turns them back into names. {ws.business.assistantServices ? 'It’s told which services you use, such as Stripe or GitHub.' : 'It isn’t told which services you use.'} {can.manage && <>You can change that in <Link to="/app/settings/privacy">Settings</Link>.</>}</p>
          <p>We don’t keep your questions or the answers. They’re gone when you leave this page.</p>
        </div>
      </details></div>
      <p className="quiet">AI gets things wrong. Check with the provider before you change anything important, or <Link to="/app/help">ask a person</Link>.</p>
    </Sect>
  );
}

function Said({ passage: p, refs }: { passage: Passage; refs: Refs }) {
  if (!p.list) return <p>{named(p.lines[0]!, refs)}</p>;
  const items = p.lines.map((x, i) => <li key={i}>{named(x, refs)}</li>);
  return p.list === 'numbered' ? <ol className="steps" start={p.start}>{items}</ol> : <ul className="plain-list">{items}</ul>;
}
/** Turns the labels the AI was given back into names. It never saw the names itself. */
function named(text: string, refs: Refs): ReactNode[] {
  return text.split(REF_PATTERN).map((part, i) => { const ref = i % 2 ? refs[part] : undefined; return i % 2 ? (ref ? <Link key={i} to={ref.to}>{ref.label}</Link> : 'one of your records') : part; });
}
