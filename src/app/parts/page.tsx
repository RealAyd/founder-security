import { createContext, type ReactNode, useContext, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { brand } from '../../shared/brand.ts';
import { Icon } from '../../ui/icons.tsx';
import type { ApiError } from '../api.ts';
import { Button } from './act.tsx';

let shown = '';
/** Names the tab, and puts keyboard and screen reader users at the new heading when they move to another screen. */
export function usePageHead(title: string) {
  const head = useRef<HTMLHeadingElement>(null);
  const { pathname } = useLocation();
  useEffect(() => { document.title = `${title} | ${brand.name}`; }, [title]);
  useEffect(() => {
    // The first page opens as normal. Only a move from one to another needs help.
    if (shown && shown !== pathname) head.current?.focus({ preventScroll: true });
    shown = pathname;
  }, [pathname]);
  return head;
}

type PageProps = {
  title: string;
  /** True when the title is something a customer typed, which our headline font may not have the letters for. */
  own?: boolean;
  intro?: ReactNode;
  back?: { to: string; label: string };
  actions?: ReactNode;
  status?: ReactNode;
  tabs?: ReactNode;
  children?: ReactNode;
};
export function Page({ title, own, intro, back, actions, status, tabs, children }: PageProps) {
  const head = usePageHead(title);
  return (
    <div className="page">
      <header className="page-head">
        {back && <Link className="back" to={back.to}><Icon name="back" />{back.label}</Link>}
        <div className="page-title"><h1 ref={head} tabIndex={-1} className={own ? 'is-own' : undefined}>{title}</h1>{status}</div>
        {intro && <div className="lead">{intro}</div>}
        {actions && <div className="row no-print">{actions}</div>}
      </header>
      {tabs}
      {children}
    </div>
  );
}

/** So that a message inside a section is headed one level below it, and one straight under the page's title isn't. */
const InSect = createContext(false);

/** A part of a page: its heading on the left when there is room, with everything else beside it. */
export function Sect({ title, note, action, children, id, wide }: { title: ReactNode; note?: ReactNode; action?: ReactNode; children?: ReactNode; id?: string; wide?: boolean }) {
  return (
    <section className={`sect${wide ? ' is-wide' : ''}`} id={id}>
      <div className="sect-head"><h2>{title}</h2>{note && <p className="quiet">{note}</p>}{action && <div className="row">{action}</div>}</div>
      <div className="sect-body"><InSect value>{children}</InSect></div>
    </section>
  );
}

export function Tabs({ label, items }: { label: string; items: [to: string, label: string, count?: number][] }) {
  const strip = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // On a phone the strip can be wider than the screen, so bring the open one into sight.
  useEffect(() => { const here = strip.current?.querySelector<HTMLElement>('[aria-current="page"]'); if (here) strip.current!.scrollLeft = here.offsetLeft - strip.current!.offsetLeft - 24; }, [pathname]);
  return <nav ref={strip} className="tabs no-print" aria-label={label}><ul>{items.map(([to, text, count]) => <li key={to}><NavLink to={to} end>{text}{count ? <span className="count">{count}</span> : null}</NavLink></li>)}</ul></nav>;
}

export const Facts = ({ items }: { items: (readonly [label: string, value: ReactNode] | false | null | undefined)[] }) => (
  <dl className="pairs">{items.filter((x) => x !== false && x != null).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || <span className="quiet">Not recorded</span>}</dd></div>)}</dl>
);

/** Nothing here yet, and what to do about it. */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  const Title = useContext(InSect) ? 'h3' : 'h2';
  return <div className="empty"><Title>{title}</Title>{children && <p>{children}</p>}{action && <div className="row">{action}</div>}</div>;
}

export const Go = ({ to, children, look = 'main', small }: { to: string; children: ReactNode; look?: 'main' | 'plain'; small?: boolean }) => (
  <Link className={`button${look === 'plain' ? ' is-plain' : ''}${small ? ' is-small' : ''}`} to={to}>{children}</Link>
);

/** A page on somebody else's website. It opens in a new tab, and says so. */
export const Away = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="away">{children}<span className="sr"> (opens in a new tab)</span><Icon name="out" size={14} /></a>
);

/** What somebody typed, word for word and line by line. Lines that start with a dash become a list. */
export function Typed({ text }: { text: string }) {
  const parts: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split('\n')) {
    const list = line.startsWith('- ');
    if (parts.at(-1)?.list !== list) parts.push({ list, lines: [] });
    parts.at(-1)!.lines.push(list ? line.slice(2) : line);
  }
  return (
    <div className="typed">{parts.map(({ list, lines }, i) => {
      const words = lines.join('\n').trim();
      return list ? <ul key={i} className="plain-list">{lines.map((l, n) => <li key={n}>{l}</li>)}</ul> : words && <p key={i}>{words}</p>;
    })}</div>
  );
}

export const Loading = ({ what = 'Loading' }: { what?: string }) => <p className="loading" role="status">{what}…</p>;

export function CantLoad({ error, retry }: { error: ApiError | Error; retry?: () => void }) {
  return (
    <div className="page"><div className="empty" role="alert">
      <h1>This didn’t load</h1><p>{error.message}</p>
      <div className="row"><Button onClick={() => (retry ? retry() : location.reload())}>Try again</Button></div>
    </div></div>
  );
}

export const NotThere = ({ what = 'That page', back = '/app' }: { what?: string; back?: string }) => (
  <Page title="We can’t find that"><Empty title={`${what} isn’t here`} action={<Go to={back}>Go back</Go>}>It may have been removed, or it belongs to another business. If you look after more than one, check the right one is open.</Empty></Page>
);
