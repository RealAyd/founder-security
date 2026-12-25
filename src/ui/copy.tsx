import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.tsx';

/** Something to paste somewhere else, with a button that copies it. If the browser won't, it's selected instead, ready to copy by hand. */
export function CopyBox({ text, what, code }: { text: string; /** What the button copies, such as "this line". */ what: string; code?: boolean }) {
  const [said, setSaid] = useState('');
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(''), 6000); return () => clearTimeout(t); }, [said]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid('Copied'); } catch {
      const all = document.createRange();
      all.selectNodeContents(box.current!);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(all);
      setSaid('Your browser wouldn’t let us copy it. It’s selected, so you can copy it yourself.');
    }
  };
  return (
    <div className="copy">
      {code ? <code ref={box}>{text}</code> : <p ref={(el) => { box.current = el; }}>{text}</p>}
      <div className="copy-act"><button type="button" className="button is-plain is-small" onClick={copy}>{said === 'Copied' && <Icon name="tick" />}{said === 'Copied' ? 'Copied' : 'Copy'}<span className="sr"> {what}</span></button><span role="status" className={said === 'Copied' ? 'sr' : 'hint'}>{said}</span></div>
    </div>
  );
}
