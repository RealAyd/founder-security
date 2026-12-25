import type { PartId, View } from '../shared/personal/parts.ts';
import { StatusLabel } from './icons.tsx';
import type { Tone } from './tones.ts';

/** What a passer-by would see through each window. Everything's on the same grid as the window itself. */
const THINGS: Record<PartId, { shape: string; lines?: string }> = {
  // An envelope on the sill.
  email: { shape: 'M34 74h48v34H34z', lines: 'M36 77l22 16l22-16' },
  // A key on a hook.
  passwords: { shape: 'M56.8 41h2.4v7h-2.4zM58 47a11 11 0 1 1 0 22a11 11 0 0 1 0-22zM58 53.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 0 0 0-9zM55 69h6v33l-3 3l-3-3zM61 83h7v5h-7zM61 92h9v6h-9z' },
  // Whoever lives there.
  home: { shape: 'M58 50a13 13 0 1 1 0 26a13 13 0 0 1 0-26zM33 108c0-18 10-28 25-28s25 10 25 28z' },
  // Boxes nobody's unpacked.
  accounts: { shape: 'M31 85h24v23H31zM58 88h26v20H58zM41 61h27v22H41z', lines: 'M43 86v7M71 89v6M54.5 62v7' },
  // A bank card.
  money: { shape: 'M35 74h46a4 4 0 0 1 4 4v30H31V78a4 4 0 0 1 4-4z', lines: 'M31 86h54M37 98h13' },
  // A picture on the wall.
  pictures: { shape: 'M32 50h52v44H32zM37.5 55.5h41v33h-41zM38 88l12-15l8 9l8-12l12.5 18zM48.5 60.5a3.8 3.8 0 1 1 0 7.6a3.8 3.8 0 0 1 0-7.6z' },
  // A phone, left where anybody can see it.
  phone: { shape: 'M47 54h22a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H47a5 5 0 0 1-5-5V59a5 5 0 0 1 5-5zM46.5 61h23v35h-23zM58 99.5a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 0 1 0-4.6z' },
};
const TONE: Record<Exclude<View['state'], 'bare'>, Tone> = { half: 'unverified', drawn: 'good', found: 'attention' };
/** How far the curtains are across, in quarters. Any progress shows, and they only meet when all of it's done. */
const across = (drawn: number) => (drawn > 0 && drawn < 1 ? Math.min(3, Math.max(1, Math.round(drawn * 4))) : drawn * 4);

const Curtain = ({ right }: { right?: boolean }) => (
  <g className={`curtain${right ? ' is-right' : ''}`}><path className="curtain-cloth" d={right ? 'M57 9h44v99H57z' : 'M15 9h44v99H15z'} /><path className="curtain-fold" d={(right ? [64, 72, 80, 88, 95] : [21, 28, 36, 44, 52]).map((x) => `M${x} 9v99`).join('')} /></g>
);

/**
 * Seven windows, seen from the street. The light's on and the curtains are open until somebody's been through what's
 * inside. The words underneath always say the same as the drawing. Before anything's been done, all seven are alike
 * and the page around them says so, so they have none. Each one takes people to its own part of `page`, which is this
 * page unless it says otherwise.
 */
export function Windows({ views, page = '' }: { views: View[]; page?: string }) {
  const begun = views.some((v) => v.state !== 'bare');
  return (
    <div className="street"><ul className="windows">
      {views.map(({ part, state, words, drawn }) => (
        <li key={part.id} className="window" data-window={state} data-drawn={across(drawn)}>
          <svg viewBox="0 0 116 122" aria-hidden="true" focusable="false">
            <path className="window-room" d="M15 9h86v99H15z" />
            <path className="window-thing" fillRule="evenodd" d={THINGS[part.id].shape} />
            {THINGS[part.id].lines && <path className="window-line" d={THINGS[part.id].lines} />}
            <Curtain /><Curtain right />
            <path className="window-wood" fillRule="evenodd" d="M8 2h100v112H8zM15 9v26h40V9zM61 9v26h40V9zM15 41v67h86V41z" />
            <path className="window-sill" d="M1 113h114v8H1z" />
          </svg>
          <div className="window-words">
            <a href={`${page}#${part.id}`}>{part.label}</a>
            {state !== 'bare' ? <StatusLabel tone={TONE[state]}>{words}</StatusLabel> : begun && <span>{words}</span>}
          </div>
        </li>
      ))}
    </ul></div>
  );
}
