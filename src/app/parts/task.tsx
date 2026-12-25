import { Link } from 'react-router';
import { EFFORTS } from '../../shared/assessment/types.ts';
import { formatDay, relativeDay } from '../../shared/dates.ts';
import type { Task, Workspace } from '../../shared/model.ts';
import { HIGH, LEVELS, levelOf } from '../../shared/levels.ts';
import { StatusLabel } from '../../ui/icons.tsx';

/** Who a task was given to. It can be somebody who has been invited and hasn't joined yet. */
export function givenTo(id: string | null, ws: Workspace): string | null {
  if (!id) return null;
  const member = ws.members.find((m) => m.userId === id);
  if (member) return member.userId === ws.me.userId ? 'you' : member.name || member.email;
  const invite = ws.invites.find((i) => i.id === id);
  return invite ? `${invite.email}, who hasn’t joined yet` : null;
}

export function taskMeta(t: Task, ws: Workspace, today: string): string {
  const given = givenTo(t.assigneeId, ws);
  return [t.effort && `${EFFORTS[t.effort]}.`, t.dueOn && `Due ${relativeDay(t.dueOn, today)}${t.dueOn < today ? `, ${formatDay(t.dueOn, 'short')}` : ''}.`, given && `Given to ${given}.`].filter(Boolean).join(' ');
}

/** Urgent or High, in the same words as a problem on a website. The rest go without, so that these two stand out. */
export const TaskLevel = ({ task }: { task: Pick<Task, 'priority'> }) => (task.priority >= HIGH ? <StatusLabel tone="attention">{LEVELS[levelOf(task.priority)]}</StatusLabel> : null);

/** A task in a short list. The action plan has the steps. */
export function TaskLines({ tasks, ws, today, ordered }: { tasks: Task[]; ws: Workspace; today: string; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List className="tasks">
      {tasks.map((t) => (
        <li key={t.id}>
          <h3><Link to={`/app/plan?task=${t.id}`}>{t.title}</Link></h3>
          <p>{t.why}</p>
          <p className="quiet"><TaskLevel task={t} /> {taskMeta(t, ws, today)}</p>
        </li>
      ))}
    </List>
  );
}
