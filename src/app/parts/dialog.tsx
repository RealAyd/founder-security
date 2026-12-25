import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../ui/icons.tsx';
import { Button, Problem, useAct } from './act.tsx';

/** The browser's own dialog: it keeps focus inside, closes with Escape and hides the page from screen readers. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = box.current!;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    // The heading, not the first field, so a phone's keyboard doesn't cover the words before anyone has read them.
    head.current?.focus();
    return () => {
      dialog.close();
      // Finishing something can remove the button that opened this. The top of the page is then the next best place.
      (before?.isConnected ? before : document.querySelector('h1'))?.focus({ preventScroll: true });
    };
  }, []);
  return (
    // Clicking the shaded area around it closes it, as people expect. Escape does the same from the keyboard.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog ref={box} className="dialog" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <div className="dialog-in">
        <header><h2 id={id} ref={head} tabIndex={-1}>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="cross" size={20} /></button></header>
        {children}
      </div>
    </dialog>
  );
}

/** Asks first, for anything that can't be undone with one press. */
export function AskFirst({ label, look = 'link', small, ...question }: Question & { label: ReactNode; look?: 'main' | 'link' | 'plain' | 'danger'; small?: boolean }) {
  const [open, setOpen] = useState(false);
  return <><Button look={look} small={small} onClick={() => setOpen(true)}>{label}</Button>{open && <Ask {...question} close={() => setOpen(false)} />}</>;
}
type Question = {
  title: string; children: ReactNode; confirm: string; work: () => Promise<unknown>; done?: string;
  /** For recording something that has happened, rather than deleting or ending something. */
  safe?: boolean;
  /** Runs as the dialog closes, for showing something that should take over the keyboard's focus. */
  after?: () => void;
};
/** Kept apart from its button, so that an old problem isn't still there the next time it opens. */
function Ask({ title, children, confirm, work, done, after, safe, close }: Question & { close: () => void }) {
  const { act, busy, problem } = useAct();
  return (
    <Dialog title={title} onClose={close}>
      <div className="stack">{children}</div>
      <Problem error={problem} />
      <div className="row"><Button look={safe ? 'main' : 'danger'} busy={busy} onClick={async () => { if (await act(work, done)) { close(); after?.(); } }}>{confirm}</Button><Button look="plain" onClick={close}>Cancel</Button></div>
    </Dialog>
  );
}
