import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { get, post } from '../api.ts';
import { CantLoad, Empty, Loading, Page } from '../parts/page.tsx';
import { When } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

type Note = { id: string; title: string; body: string; link: string; createdAt: string; readAt: string | null };

export function Notifications() {
  const { ws, can } = useInside();
  const bid = ws.business.id;
  const client = useQueryClient();
  const { data, error, refetch } = useQuery({ queryKey: ['notifications', bid], queryFn: () => get<{ notifications: Note[] }>(`/b/${bid}/notifications`), refetchOnMount: 'always' });
  // Opening this page clears the number in the menu. What was new stays marked until you leave.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const unread = data?.notifications.filter((n) => !n.readAt).map((n) => n.id).join() ?? '';
  useEffect(() => {
    if (!unread) return;
    setFresh((old) => new Set([...old, ...unread.split(',')]));
    post(`/b/${bid}/notifications/read`).then(() => client.invalidateQueries({ queryKey: ['notifications', bid] }), () => { /* they are simply still marked as new next time */ });
  }, [unread, bid, client]);

  if (error && !data) return <CantLoad error={error} retry={refetch} />;
  if (!data) return <Loading />;
  return (
    <Page title="Notifications" intro={can.manage && <p>What’s changed and what’s coming up. <Link to="/app/settings/sign-in#emails">Choose what we email you about</Link>.</p>}>
      {data.notifications.length ? (
        <ul className="lines">{data.notifications.map((n) => (
          <li key={n.id}>
            <span className="grow"><Link to={n.link}>{n.title}</Link>{fresh.has(n.id) && <> <span className="count">New</span></>}{n.body && <span className="under">{n.body}</span>}</span>
            <span className="quiet"><When at={n.createdAt} /></span>
          </li>
        ))}</ul>
      ) : <Empty title="Nothing new">{can.read ? 'We’ll tell you here when a date is coming up, something changes on your website, somebody finishes a task, or there’s news about a request.' : 'We’ll tell you here when somebody gives you something to do.'}</Empty>}
      {data.notifications.length > 0 && <p className="quiet">We keep these for six months.</p>}
    </Page>
  );
}
