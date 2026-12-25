import type { ReactNode } from 'react';
import { KeyShape } from './icons.tsx';

/** held: the key is on the hook. away: someone else has it. unknown: nobody is sure. empty: not said yet. */
export type SlotState = 'held' | 'away' | 'unknown' | 'empty';
export type Slot = { id: string; label: ReactNode; state: SlotState; children: ReactNode };

/**
 * The key rack. Every hook has the outline of its key painted on the board,
 * the way a workshop marks where each tool belongs, so a missing key is obvious.
 * `moved` names the keys that have changed since the board was last seen.
 */
export function Rack({ slots, className, moved }: { slots: Slot[]; className?: string; moved?: ReadonlySet<string> }) {
  return (
    <ul className={`rack${className ? ` ${className}` : ''}`}>
      {slots.map((s, i) => (
        <li key={s.id} className="slot" data-state={s.state} data-slot={s.id} data-moved={moved?.has(s.id) || undefined}>
          <span className="hook">
            <KeyShape cut={i} className="key-outline" />
            <KeyShape cut={i} className="key" />
          </span>
          <div className="tag">
            <div className="tag-label">{s.label}</div>
            {s.children}
          </div>
        </li>
      ))}
    </ul>
  );
}
