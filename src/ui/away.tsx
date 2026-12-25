import type { ReactNode } from 'react';
import { Icon } from './icons.tsx';

/** A page on somebody else's website. It opens in a new tab, and says so. They aren't told which page it was opened from. */
export const Away = ({ href, children, button }: { href: string; children: ReactNode; button?: boolean }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={button ? 'button is-plain is-small' : 'away'}>{children}<span className="sr"> (opens in a new tab)</span><Icon name="out" size={14} /></a>
);
