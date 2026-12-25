import { type ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { brand } from '../../shared/brand.ts';
import { Icon, TagMark } from '../../ui/icons.tsx';
import { signOut } from '../session.tsx';

/** `counted` finishes the sentence for screen readers: "5 urgent or high". */
export type NavItem = readonly [to: string, label: string, count?: number, counted?: string];
/** A few pages that belong together, under a word that says what they're for. A short menu doesn't need the words. */
export type NavGroup = { title?: string; items: readonly NavItem[] };

type Props = {
  /** Whose pages these are, shown under our name and along the top of a phone. */
  name: string;
  home: string;
  /** Takes the place of the name in the side bar for somebody with more than one business. */
  switcher?: ReactNode;
  groups: NavGroup[];
  you: string;
  bell?: ReactNode;
  children: ReactNode;
};

/** The board down the side of every signed-in page. On a phone it becomes a menu. */
export function Chrome({ name, home, switcher, groups, you, bell, children }: Props) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname, name]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); document.getElementById('menu-button')?.focus(); } };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  return (
    <div className={`app${open ? ' is-open' : ''}`}>
      <a className="skip" href="#main">Skip to the main content</a>
      <header className="chrome">
        <div className="top">
          <Link className="side-brand" to={home} aria-label={`${brand.name}, first page`}><TagMark /></Link>
          <p className="side-business">{name}</p>
          {bell}
          <button type="button" id="menu-button" className="icon-button" aria-expanded={open} aria-controls="side" onClick={() => setOpen(!open)}><Icon name={open ? 'cross' : 'menu'} size={22} /><span className="sr">Menu</span></button>
        </div>
        <div className="side" id="side">
          <Link className="side-brand" to={home}><TagMark />{brand.name}</Link>
          {switcher || <p className="side-business">{name}</p>}
          <nav className="side-nav" aria-label="Main">
            {groups.filter((g) => g.items.length).map((g) => {
              const id = g.title ? `menu-${g.title.toLowerCase().replaceAll(' ', '-')}` : undefined;
              return (
                <div key={g.items[0]![0]} className="side-group">
                  {g.title && <p className="side-title" id={id}>{g.title}</p>}
                  <ul aria-labelledby={id}>{g.items.map(([to, label, count, counted]) => <li key={to}><NavLink to={to} end={to === home}><span>{label}</span>{count ? <span className="count">{count}<span className="sr"> {counted}</span></span> : null}</NavLink></li>)}</ul>
                </div>
              );
            })}
          </nav>
          <p className="side-you"><span>{you}</span><button type="button" onClick={() => void signOut()}>Sign out</button></p>
        </div>
      </header>
      <main id="main" className="main" tabIndex={-1}>{children}</main>
    </div>
  );
}
