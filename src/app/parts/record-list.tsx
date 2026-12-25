import { useInfiniteQuery } from '@tanstack/react-query';
import { formatDay } from '../../shared/dates.ts';
import { AUDIT, type AuditEntry } from '../../shared/model.ts';
import { get } from '../api.ts';
import { Button } from './act.tsx';
import { CantLoad, Empty, Loading, Sect } from './page.tsx';

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const subject = (s: string) => (/^\d{4}-\d\d-\d\d$/.test(s) ? formatDay(s) : s);

type Entry = AuditEntry & { business: string | null };
const words = (e: Entry, ours?: boolean) => (ours && e.action === 'support.view' ? 'looked, with permission, at a customer’s records' : AUDIT[e.action] ?? 'changed');

/** Who did what, a day at a time, newest first. Our own console says which customer it was about. */
export function RecordList({ path, ours }: { path: string; ours?: boolean }) {
  const { data, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['record', path], refetchOnMount: 'always', initialPageParam: '',
    queryFn: ({ pageParam }) => get<{ entries: Entry[]; next: string | null }>(`${path}?before=${encodeURIComponent(pageParam)}`), getNextPageParam: (page) => page.next,
  });
  if (error && !data) return <CantLoad error={error} retry={refetch} />;
  if (!data) return <Loading />;
  const days = new Map<string, Entry[]>();
  for (const e of data.pages.flatMap((p) => p.entries)) { const day = dayName.format(new Date(e.at)); days.set(day, [...(days.get(day) ?? []), e]); }
  if (!days.size) return <Empty title="Nothing yet" />;
  return (
    <>
      {[...days].map(([day, entries]) => (
        <Sect key={day} title={day}>
          <ul className="lines">{entries.map((e) => (
            <li key={e.id}>
              <span className="grow"><strong>{e.actor}</strong>{e.email && e.email !== e.actor && <span className="quiet"> ({e.email})</span>}{e.staff && !ours && ' from our team'} {words(e, ours)} {subject(e.subject)}{ours && e.business && <span className="under">{e.business}</span>}</span>
              <span className="quiet"><time dateTime={e.at}>{clock.format(new Date(e.at))}</time></span>
            </li>
          ))}</ul>
        </Sect>
      ))}
      {hasNextPage && <div className="row"><Button look="plain" busy={isFetchingNextPage} onClick={() => void fetchNextPage()}>Show older entries</Button></div>}
    </>
  );
}
