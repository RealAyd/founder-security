import { useState } from 'react';
import { askForTag, type Clue, clueWords, metaTag, RECORD, recordValue } from '../shared/watch/proof.ts';
import { CopyBox } from './copy.tsx';
import { Icon } from './icons.tsx';

type Props = { code: string; domain: string; host: string; borrowed: boolean; /** Who seems to keep the domain's records. */ keeper?: string; /** Looks for the code. Gives back why it wasn't there. */ look: () => Promise<Clue | null> };

/** A line on shop.example.com says nothing about the rest of example.com. Only a record on the domain does. */
export const onlyThisOne = (w: { proof: 'dns' | 'page' | null; host: string; domain: string; borrowed: boolean }) => w.proof === 'page' && !w.borrowed && w.host !== w.domain;

function Look({ look, borrowed, what }: Pick<Props, 'look' | 'borrowed'> & { what: string }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const go = async () => {
    if (busy) return;
    setBusy(true); setSaid('');
    try { const clue = await look(); setSaid(clue ? clueWords(clue, borrowed) : ''); } catch (error) { setSaid((error as Error).message); }
    setBusy(false);
  };
  return (
    <>
      <div className="row"><button type="button" className="button" onClick={go} aria-disabled={busy}>{busy ? `Looking for your ${what}` : `Look for my ${what}`}</button></div>
      <p role="status" className={said ? 'note is-warning' : 'sr'}>{said}</p>
    </>
  );
}

function TheRecord({ code, domain, keeper }: Pick<Props, 'code' | 'domain' | 'keeper'>) {
  return (
    <>
      <p>Do this wherever the records for {domain} are kept{keeper ? `. That looks like ${keeper}` : ', which is usually the company you bought it from'}. It covers every address under your domain, and your website doesn’t change at all.</p>
      <dl className="pairs record">
        <div><dt>Type</dt><dd>TXT</dd></div>
        <div><dt>Name</dt><dd><CopyBox text={RECORD} what="the name" code /></dd></div>
        <div><dt>Value</dt><dd><CopyBox text={recordValue(code)} what="the value" code /></dd></div>
      </dl>
    </>
  );
}

/** For somebody who's already shown that one address is theirs, and would like us to look at the rest of the domain too. */
export const CoverItAll = ({ look, ...rest }: Pick<Props, 'code' | 'domain' | 'keeper' | 'look'>) => (
  <div className="prove"><TheRecord {...rest} /><Look look={look} borrowed={false} what="record" /></div>
);

/** How the owner shows a website is theirs. Any one of the ways will do. The same on the free page and in the app. */
export function ProveIt({ code, domain, host, borrowed, keeper, look }: Props) {
  return (
    <div className="prove">
      <p>Pick whichever is easiest for you. You only need one.{!borrowed && host !== domain && ` The first two cover ${host} and nothing else. The third covers everything under ${domain}.`}</p>
      <div className="folds">
        <details><summary><span>Ask the tool that built it</span><Icon name="down" /></summary><div className="gap">
          <p>If you made your website with Lovable, Bolt, Replit, Cursor or something like them, paste this in. Then publish.</p>
          <CopyBox text={askForTag(code)} what="this request" />
        </div></details>
        <details><summary><span>Add a line to your home page yourself</span><Icon name="down" /></summary><div className="gap">
          <p>It goes inside the <code>&lt;head&gt;</code> of your home page. Most website builders have a place for it in their settings, often called custom code or code injection. Visitors won’t see it.</p>
          <CopyBox text={metaTag(code)} what="this line" code />
        </div></details>
        {!borrowed && (
          <details><summary><span>Add a record to your domain</span><Icon name="down" /></summary><div className="gap"><TheRecord code={code} domain={domain} keeper={keeper} /></div></details>
        )}
      </div>
      <Look look={look} borrowed={borrowed} what="code" />
      <p className="quiet">Leave it on {host} for as long as you want us to look. Take it away and we stop.</p>
    </div>
  );
}
