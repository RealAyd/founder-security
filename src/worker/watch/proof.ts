import { FILE, RECORD, recordValue, TAG } from '../../shared/watch/proof.ts';
import type { AppEnv } from '../env.ts';
import { fingerprint } from '../lib/crypto.ts';
import type { Outside } from './outside.ts';
import { readPage } from './page.ts';
import { home, isPage, sameSite, type Site } from './site.ts';

/**
 * The code that proves a website belongs to whoever is asking. It's worked out from the website and from a
 * secret only that person or business has, so nobody else's code works, and there's nothing to keep.
 * `who` is a token kept in the visitor's own browser, or the business when it's done in the app.
 */
export const proofCode = async (env: AppEnv, host: string, who: string) => `fs-${(await fingerprint(env, 'website-proof', `${host}\n${who}`)).slice(0, 20)}`;

/**
 * Looks for the code in the three places it can be. `family` holds the codes of the same business's other
 * websites on this domain: a record for the whole domain counts for every address under it.
 */
export async function findProof(out: Outside, site: Pick<Site, 'host' | 'domain' | 'borrowed'>, code: string, family: string[] = []): Promise<'dns' | 'page' | null> {
  const wanted = [code, ...family].map(recordValue);
  if (!site.borrowed) {
    const { answers } = await out.name(`${RECORD}.${site.domain}`, 'TXT');
    if (answers.some((a) => wanted.includes(a.trim()))) return 'dns';
  }
  const stay = sameSite(site.host);
  const file = await out.visit(`https://${site.host}${FILE}`, { stay, read: 400 });
  if (file.reply?.status === 200 && !file.left && !isPage(file.reply) && file.reply.body.split(/\s+/).includes(code)) return 'page';
  const front = await home(out, { ...site, mark: async () => '' }, 60_000);
  if (front.reply?.status !== 200 || front.left) return null;
  // Only the part of the page its owner writes. Further down there can be things that visitors have posted.
  const head = front.reply.body.split(/<\/head\s*>|<body[\s>]/i)[0]!;
  return readPage(head).tags.some((t) => t.name === 'meta' && t.at.name === TAG && t.at.content === code) ? 'page' : null;
}
