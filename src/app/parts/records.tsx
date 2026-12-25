import { type ReactNode, useState } from 'react';
import type { z } from 'zod';
import { formatDay } from '../../shared/dates.ts';
import type { Person, Workspace } from '../../shared/model.ts';
import { Button } from './act.tsx';
import { Dialog } from './dialog.tsx';
import type { Options } from './form.tsx';

/** Turns a stored record back into what its form sends: the same fields, without the parts only the server sets. */
export const bodyOf = <S extends z.ZodType>(schema: S, record: unknown) => schema.parse(record) as z.input<S>;

export const nameOf = (id: string | null, list: { id: string; name: string }[], otherwise = '') => list.find((x) => x.id === id)?.name ?? otherwise;

export const peopleOptions = (ws: Workspace, keep?: string | null): Options => ws.people.filter((p) => p.status !== 'left' || p.id === keep).map((p) => [p.id, p.name] as const);
export const assetOptions = (ws: Workspace): Options => [...ws.assets].sort((a, b) => a.name.localeCompare(b.name)).map((a) => [a.id, a.name] as const);
/** Everyone who can be given something to do, including people who have been invited but haven't joined yet. */
export const assigneeOptions = (ws: Workspace): Options => [
  ...ws.members.filter((m) => m.role !== 'viewer').map((m) => [m.userId, m.userId === ws.me.userId ? `${m.name || m.email} (you)` : m.name || m.email] as const),
  ...ws.invites.filter((i) => i.role !== 'viewer').map((i) => [i.id, `${i.email} (invited)`] as const),
];
export const isFounder = (p: Person) => p.kind === 'founder';

/** A button that opens a dialog, for forms short enough not to need a page of their own. */
export function DialogButton({ label, title, look = 'plain', small, children }: { label: ReactNode; title: string; look?: 'main' | 'plain' | 'link'; small?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <><Button look={look} small={small} onClick={() => setOpen(true)}>{label}</Button>{open && <Dialog title={title} onClose={close}>{children(close)}</Dialog>}</>;
}

/** An exact moment, in the reader's own time zone. */
const moment = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const When = ({ at }: { at: string }) => <time dateTime={at}>{at.length > 10 ? moment.format(new Date(at)) : formatDay(at, 'short')}</time>;
