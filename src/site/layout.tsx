import type { ReactNode } from 'react';
import { CHECKS } from '../shared/assessment/checks.ts';
import { brand } from '../shared/brand.ts';
import { Icon, TagMark } from '../ui/icons.tsx';

export type Page = {
  path: string;
  title: string;
  /** For search results and link previews. */
  description: string;
  body: ReactNode;
  entry?: 'site' | 'check' | 'website' | 'personal' | 'app';
  /** Set for pages that should not appear in search results. */
  hidden?: boolean;
  /** Set for pages that supply their own page frame. */
  bare?: boolean;
};

export const PRIMARY = 'Check my security — Free';

const NAV: [string, string][] = [
  ['/website-check', 'Website check'],
  ['/personal-check', 'Personal check'],
  ['/services/founders', 'Services'],
  ['/pricing', 'Pricing'],
  ['/guides', 'Guides'],
  ['/how-we-protect-you', 'How we protect you'],
];

const FOOT: { title: string; links: [string, string][] }[] = [
  { title: 'Free checks', links: [['/website-check', 'Website check'], ['/personal-check', 'Personal check'], ...CHECKS.map((c): [string, string] => [c.path, c.name])] },
  { title: 'Services', links: [['/services/founders', 'For founders'], ['/services/agencies', 'For agencies'], ['/credential-migration', 'Moving your credentials'], ['/pricing', 'Pricing'], ['/sample-report', 'Sample report']] },
  { title: 'Trust', links: [['/how-we-protect-you', 'How we protect you'], ['/team', 'Who does the reviews'], ['/security', 'Report a security problem'], ['/our-checker', 'Our website checker'], ['/privacy', 'Privacy'], ['/terms', 'Terms']] },
  { title: 'Learn and talk', links: [['/guides', 'Guides'], ['/contact', 'Book a consultation'], ['/app/sign-in', 'Sign in']] },
];

const current = (path: string, href: string) => (path === href || (href !== '/' && path.startsWith(`${href}/`)) || (href === '/services/founders' && ['/services/agencies', '/credential-migration'].includes(path)) ? 'page' as const : undefined);

export function Frame({ path, children }: { path: string; children: ReactNode }) {
  const nav = NAV.map(([href, label]) => <li key={href}><a href={href} aria-current={current(path, href)}>{label}</a></li>);
  return (
    <>
      <a className="skip" href="#main">Skip to the main content</a>
      <header className="site-head">
        <div className="wrap">
          <a className="brand" href="/"><TagMark />{brand.name}</a>
          <nav className="nav-wide" aria-label="Main"><ul>{nav}</ul></nav>
          <a className="sign-in" href="/app/sign-in">Sign in</a>
          <details className="nav-small">
            <summary><Icon name="menu" size={20} />Menu</summary>
            <nav aria-label="Main"><ul>{nav}<li><a href="/contact">Book a consultation</a></li><li><a href="/app/sign-in">Sign in</a></li></ul></nav>
          </details>
        </div>
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="site-foot">
        <div className="wrap">
          <div className="foot-top">
            <p className="foot-line">Security for founders who build with AI.</p>
            {FOOT.map((g) => (
              <nav key={g.title} aria-label={g.title}>
                <h2>{g.title}</h2>
                <ul>{g.links.map(([href, label]) => <li key={href}><a href={href}>{label}</a></li>)}</ul>
              </nav>
            ))}
          </div>
          <p className="foot-small">
            {brand.legal.company ? `${brand.legal.company}, registered in England and Wales, number ${brand.legal.number}. ${brand.legal.address}. ` : ''}
            We don’t use trackers, advertising or cookies that follow you.
          </p>
        </div>
      </footer>
    </>
  );
}

/** The top of every page except the home page. */
export const Opening = ({ title, lead, children }: { title: string; lead: ReactNode; children?: ReactNode }) => (
  <header className="opening"><div className="wrap"><h1>{title}</h1><p className="lead">{lead}</p>{children}</div></header>
);

/** A heading on the left with its content on the right, so a long page can be skimmed by its headings alone. */
export const Part = ({ title, id, tint, children }: { title: string; id?: string; tint?: boolean; children: ReactNode }) => (
  <section className={`part${tint ? ' is-tint' : ''}`} id={id}><div className="wrap"><h2>{title}</h2><div className="part-body">{children}</div></div></section>
);

export const Closing = ({ title, text, action = ['/check', PRIMARY], second }: { title: string; text: string; action?: [string, string]; second?: [string, string] }) => (
  <section className="closing">
    <div className="wrap">
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="row"><a className="button" href={action[0]}>{action[1]}</a>{second && <a href={second[0]}>{second[1]}</a>}</div>
    </div>
  </section>
);
