import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { inShort, lastLooked } from '../../shared/watch/results.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { forgetWebsite, type SavedWebsite } from '../../ui/saved-website.ts';
import { api, type Options } from '../api.ts';
import { useInside } from '../session.tsx';
import { Toggle } from './act.tsx';
import { When } from './records.tsx';

/** Each website in a line, for its own page and for the overview. */
export function WebsiteLines() {
  const { ws } = useInside();
  return (
    <ul className="lines">{ws.websites.map((w) => {
      const { tone, words } = inShort(w, ws.problems);
      const at = lastLooked(w);
      return (
        <li key={w.id}>
          <span className="grow"><Link to={`/app/websites/${w.id}`}>{w.host}</Link><span className="under">{at && <>Looked at <When at={at} />. </>}{w.watch ? 'We look every day.' : 'We don’t look at it unless you ask.'}{!w.proof && ' Five doors are waiting for you.'}</span></span>
          <StatusLabel tone={tone}>{words}</StatusLabel>
        </li>
      );
    })}</ul>
  );
}

/**
 * Moves a website that was checked in this browser into the account, and gives back its id. The code only works with the
 * word it came from, so that goes too. If the code was already there, we look for it straight away and don't ask again.
 */
export async function bringWebsite({ host, visitor, proof }: SavedWebsite, send: (path: string, body: unknown, options?: Options) => Promise<string>): Promise<string> {
  const id = await send('/websites', { address: host, visitor }, { mayContainCodes: true });
  forgetWebsite();
  // If it's gone since, the website's own page says so, and says how to put it back.
  if (proof) await send(`/websites/${id}/proof`, {}).catch(() => null);
  return id;
}

/** Nobody is emailed until they ask to be. It's the same switch wherever it's shown. */
export function EmailsToggle() {
  const { ws, me } = useInside();
  const client = useQueryClient();
  return (
    <Toggle on={me.businesses.find((b) => b.id === ws.business.id)?.emailReminders ?? false} done="Saved" label="Email me when something needs attention"
      hint="Something serious on one of your websites, a date that’s coming up, and on Mondays a short count of what’s open. An email only asks you to sign in. It never says what’s wrong."
      save={async (emailReminders) => { await api('PATCH', `/b/${ws.business.id}/preferences`, { emailReminders }); await client.invalidateQueries({ queryKey: ['me'] }); }} />
  );
}
