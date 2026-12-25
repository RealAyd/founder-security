import type { Tone } from './tones.ts';

/** Three different keys, so a row of them looks like a real key rack rather than a pattern. */
const BOWS = [
  'M24 3a19 19 0 1 1 0 38a19 19 0 1 1 0-38zM24 9a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z',
  'M13 4h22a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H13a8 8 0 0 1-8-8V12a8 8 0 0 1 8-8zM24 9a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z',
  'M24 2l18 10.5v19L24 42L6 31.5v-19zM24 9a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z',
];
const TEETH = ['M27 64h10v7h-5v4h5v8H27z', 'M27 61h7v5h5v6h-5v5h5v6H27z', 'M27 67h11v9h-5v7h-6z'];

export function KeyShape({ cut, className }: { cut: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 100" width="48" height="100" aria-hidden="true" focusable="false">
      <path fillRule="evenodd" d={BOWS[cut % 3]} />
      <path d="M19 38h10v54l-5 5-5-5z" />
      <path d={TEETH[cut % 3]} />
      <path className="key-groove" d="M23 46v42" />
    </svg>
  );
}

/** The mark: a key tag on its ring. */
export function TagMark() {
  return (
    <svg className="mark" viewBox="0 0 28 34" width="28" height="34" aria-hidden="true" focusable="false">
      <path className="mark-tag" d="M7 9h14l5 5v19H2V14z" />
      <circle className="mark-hole" cx="14" cy="15.5" r="2.6" />
      <path className="mark-ring" d="M14 15.5C9 11 9.5 1.5 14 1.5S19 11 14 15.5" />
    </svg>
  );
}

const SHAPES: Record<Tone, string> = {
  good: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM6.9 11.3L3.8 8.2l1.3-1.3l1.8 1.8l4-4l1.3 1.3z',
  improve: 'M8 1.2L15.4 14.5H.6zM7.2 6h1.6v4.4H7.2zM7.2 11.5h1.6v1.6H7.2z',
  attention: 'M5 1h6l4 4v6l-4 4H5l-4-4V5zM7.1 4h1.8v5H7.1zM7.1 10.3h1.8v1.8H7.1z',
  unverified: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM8 2.8a5.2 5.2 0 1 1 0 10.4A5.2 5.2 0 0 1 8 2.8z',
  not_asked: 'M2 7h12v2H2z',
};

/** Each status has its own shape as well as its own colour, and always comes with words. */
export function StatusLabel({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={`status is-${tone}`}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path fillRule="evenodd" d={SHAPES[tone]} /></svg>
      {children}
    </span>
  );
}

/** A status that arrives as a word with its shape, such as how an area or an account stands. */
export const Standing = ({ of }: { of: { tone: Tone; word: string } }) => <StatusLabel tone={of.tone}>{of.word}</StatusLabel>;

const LINES = {
  tick: 'M3 8.5l3.5 3.5L13 4.5',
  cross: 'M4 4l8 8M12 4l-8 8',
  down: 'M4 6l4 4l4-4',
  plus: 'M8 3v10M3 8h10',
  back: 'M10 3L5 8l5 5',
  next: 'M6 3l5 5l-5 5',
  out: 'M6.5 3.5H3.5v9h9v-3M9 3h4v4M13 3L7.5 8.5',
  file: 'M4 1.8h5.5L12.5 5v9.2H4zM9 1.8V5.5h3.5',
  bell: 'M4 11V7a4 4 0 0 1 8 0v4l1.2 1.5H2.8zM6.7 14.2h2.6',
  menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
} as const;
export type LineIcon = keyof typeof LINES;
export const Icon = ({ name, size = 16 }: { name: LineIcon; size?: number }) => (
  <svg className="icon" viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false"><path d={LINES[name]} /></svg>
);
