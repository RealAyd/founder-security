import { type Clue, FILE, RECORD, recordValue, TAG } from '../../shared/watch/proof.ts';
import type { AppEnv } from '../env.ts';
import { fingerprint } from '../lib/crypto.ts';
import type { Outside } from './outside.ts';
import { readPage } from './page.ts';
import { asks, home, isPage, sameSite, type Site, turnedAway } from './site.ts';

/**
 * The code that proves a website belongs to whoever is asking. It's worked out from the website and from a
 * secret only that person or business has, so nobody else's code works, and there's nothing to keep.
 * `who` is a token kept in the visitor's own browser, or the business when it's done in the app.
 */
export const proofCode = async (env: AppEnv, host: string, who: string) => `fs-${(await fingerprint(env, 'website-proof', `${host}\n${who}`)).slice(0, 20)}`;

export type Looked = {
  proof: 'dns' | 'page' | null;
  /** The likeliest reason, when it wasn't there. */
  clue: Clue;
  /** We could look everywhere it might be, and it's not there. Without this, it may only be that we couldn't look. */
  gone: boolean;
};

/**
 * Looks for the code in the three places it can be. `family` holds the codes of the same business's other
 * websites on this domain: a record for the whole domain counts for every address under it.
 */
export async function findProof(out: Outside, site: Pick<Site, 'host' | 'domain' | 'borrowed'>, code: string, family: string[] = []): Promise<Looked> {
  const wanted = [code, ...family].map(recordValue);
  const there = (proof: 'dns' | 'page'): Looked => ({ proof, clue: 'nothing', gone: false });
  let clue: Clue = 'nothing';
  let sure = true;
  if (!site.borrowed) {
    const { answers, known } = await out.name(`${RECORD}.${site.domain}`, 'TXT');
    if (answers.some((a) => wanted.includes(a.trim()))) return there('dns');
    clue = answers.length ? 'other_code' : known ? 'nothing' : 'unread';
    sure = known;
  }
  // The other two places are on the website itself, and it may not want us there.
  if ((await asks(out, site.host)).us) return { proof: null, clue: 'keep_out', gone: false };
  const file = await out.visit(`https://${site.host}${FILE}`, { stay: sameSite(site.host), read: 400 });
  if (file.reply?.status === 200 && !file.left && !isPage(file.reply)) {
    if (file.reply.body.split(/\s+/).includes(code)) return there('page');
    clue = 'other_code';
  }
  const front = await home(out, site.host);
  const nothing = (why: Clue, read = false): Looked => ({ proof: null, clue: clue === 'nothing' ? why : clue, gone: sure && read });
  if (front.left) return nothing('moved', true);
  if (!front.reply) return nothing('silent');
  if (turnedAway(front.reply)) return nothing('turned_away');
  if (front.reply.status !== 200) return nothing('silent');
  // Only the part of the page its owner writes. Further down there can be things that visitors have posted.
  const lines = readPage(front.reply.body).head.filter((t) => t.name === 'meta' && t.at.name === TAG);
  if (lines.some((t) => t.at.content === code)) return there('page');
  if (lines.length) clue = 'other_code';
  return nothing(front.reply.body.includes(code) ? 'too_low' : 'nothing', true);
}
