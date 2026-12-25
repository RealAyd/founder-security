import { type ReactNode, StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

/**
 * Swaps the page that's written into the file for the one that works. Whatever somebody had begun before this script
 * arrived is still there afterwards: what they typed in the first box, where the cursor was, and what they'd opened.
 * It happens in one go, so nothing can be typed or pressed in between and then lost.
 */
export function takeOver(id: string, page: (typed: string) => ReactNode): void {
  const root = document.getElementById(id)!;
  const box = root.querySelector('input');
  const [typing, typed, from, to] = [document.activeElement === box, box?.value ?? '', box?.selectionStart ?? null, box?.selectionEnd ?? null];
  const opened = new Map([...root.querySelectorAll<HTMLDetailsElement>('details[id]')].map((d) => [d.id, d.open]));
  flushSync(() => createRoot(root).render(<StrictMode>{page(typed)}</StrictMode>));
  for (const d of root.querySelectorAll<HTMLDetailsElement>('details[id]')) d.open = opened.get(d.id) ?? d.open;
  const now = root.querySelector('input');
  if (box && now && typing) { now.focus({ preventScroll: true }); now.setSelectionRange(from, to); }
}
