import type { StepResult } from '../../shared/watch/types.ts';
import { each, type Outside } from './outside.ts';
import { readPage, resolved } from './page.ts';
import { home, Notes, opened, type Site } from './site.ts';

const MOST = 26;
/** Following these would do something, not show something. */
const LEAVE = /\/(?:log-?out|sign-?out|unsubscribe|delete|remove|cart\/add|add-to-cart)\b|\/cdn-cgi\/|[?&](?:add-to-cart|action|token)=/i;

/** Opens what the home page links to, on the same website, to find the pages and pictures that are missing. */
export async function links(out: Outside, site: Site): Promise<StepResult> {
  const n = new Notes('links');
  const at = await home(out, site, 250_000);
  const front = opened(at, n);
  if (!front) return n.result();

  const nothing = await out.ask(`${at.base}/fsc-${crypto.randomUUID().slice(0, 8)}`);
  if (nothing.reply && nothing.reply.status < 400) return n.missed('Your website gives the same answer for every address, even ones that don’t exist. So we can’t tell from outside which pages are missing.').result();

  const page = readPage(front.body);
  const here = resolved([...page.urls('a', 'href'), ...page.urls('img', 'src'), ...page.tags.filter((t) => t.name === 'link' && /icon|stylesheet/i.test(t.at.rel ?? '')).map((t) => t.at.href ?? ''), ...page.urls('script', 'src')], front.url.href)
    .filter((u) => u.origin === at.base && u.href !== front.url.href && !LEAVE.test(u.pathname + u.search));
  if (!here.length) return n.looked('dead-links').note('We didn’t find any links to follow on your home page. If it’s drawn by code in the browser, we can’t see them.').result();

  const dead: string[] = [];
  let silent = 0;
  await each(here.slice(0, MOST), async (u) => {
    const { reply } = await out.ask(u);
    if (!reply) silent += 1;
    else if (reply.status === 404 || reply.status === 410 || reply.status >= 500) dead.push(u.pathname);
  });
  if (here.length > MOST) n.missed(`Your home page has ${here.length} links on it. We followed ${MOST}.`);
  if (silent) n.missed(`${silent === 1 ? 'One link' : `${silent} links`} didn’t answer in time.`);
  else n.looked('dead-links');
  if (dead.length) n.problem('dead-links', { more: [...new Set(dead)].toSorted() });
  return n.result();
}
