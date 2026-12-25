import type { ReactNode } from 'react';
import type { DoorState } from '../shared/watch/results.ts';

export type Door = { id: string; label: ReactNode; state: DoorState; children?: ReactNode };

/**
 * A row of front doors, one for each thing we look at. The outline is there from the start. The door is hung when
 * we try it, and swings open if we find something. The words underneath always say the same as the drawing.
 */
export const Doors = ({ doors }: { doors: Door[] }) => (
  <ul className="doors">
    {doors.map((d) => (
      <li key={d.id} className="door" data-door={d.state}>
        <span className="door-step" aria-hidden="true">
          <span className="door-frame">
            <span className="door-leaf">
              <svg viewBox="0 0 44 88" focusable="false">
                <path className="door-light" d="M7 17a15 11 0 0 1 30 0z" />
                <path className="door-panel" d="M7 23h12v20H7zM25 23h12v20H25zM7 54h12v26H7zM25 54h12v26H25z" />
                <path className="door-metal" d="M16 47h12v3H16z" />
                <circle className="door-metal door-knob" cx="39.4" cy="48.5" r="1.9" />
                <path className="door-query" d="M17.5 34c0-3.4 2-5.2 4.7-5.2s4.6 1.7 4.6 4.3c0 3.6-4.6 3.7-4.6 7.3M22.2 45v.4" />
              </svg>
            </span>
          </span>
        </span>
        <div className="door-words"><strong>{d.label}</strong>{d.children}</div>
      </li>
    ))}
  </ul>
);
