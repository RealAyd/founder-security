import { type RefObject, useEffect, useRef, useState } from 'react';
import { Icon } from './icons.tsx';

/** Copies something to paste somewhere else. If the browser won't, the words are selected instead, when they're on the page, ready to copy by hand. */
export function CopyButton({ text, what, box }: { text: string; /** What the button copies, such as "this line". */ what: string; box?: RefObject<HTMLElement | null> }) {
  const [said, setSaid] = useState('');
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 6000); return () => clearTimeout(t); }, [said]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid('Copied'); } catch {
      if (box?.current) {
        const all = document.createRange();
        all.selectNodeContents(box.current);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(all);
      }
      setSaid(`Your browser wouldn’t let us copy it. ${box ? 'It’s selected, so you can copy it yourself.' : 'You can select it and copy it yourself.'}`);
    }
  };
  return <div className="copy-act"><button type="button" className="button is-plain is-small" onClick={copy}>{said === 'Copied' && <Icon name="tick" />}{said === 'Copied' ? 'Copied' : 'Copy'}<span className="sr"> {what}</span></button><span role="status" className={said === 'Copied' ? 'sr' : 'hint'}>{said}</span></div>;
}

/** Something to paste somewhere else, with a button that copies it. */
export function CopyBox({ text, what, code }: { text: string; what: string; code?: boolean }) {
  const box = useRef<HTMLElement>(null);
  return (
    <div className="copy">
      {code ? <code ref={box}>{text}</code> : <p ref={(el) => { box.current = el; }}>{text}</p>}
      <CopyButton text={text} what={what} box={box} />
    </div>
  );
}
