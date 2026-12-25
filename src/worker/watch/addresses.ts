import { plainHost } from '../../shared/watch/address.ts';
import type { Address, StepResult } from '../../shared/watch/types.ts';
import { fromHosts } from './known.ts';
import { each, type Outcome, type Outside, readJson } from './outside.ts';
import { readPage } from './page.ts';
import { again, domainOf, Notes, type Site, turnedAway } from './site.ts';

const COMMON = ['app', 'api', 'admin', 'staging', 'dev', 'test', 'beta', 'demo', 'portal', 'dashboard', 'blog', 'shop', 'mail', 'old', 'help', 'status'];
/** Names people give to copies and tools that were never meant for visitors. */
const PRIVATE = /^(?:staging|stage|dev|develop|development|test|testing|uat|qa|preview|sandbox|old|backup|admin|internal|intranet|phpmyadmin|adminer|jenkins|grafana|kibana|db|database)(?:\d*$|[-.])|[-.](?:staging|dev|test|uat|backup)$/;

/** What a hosting company says when an address points at it and nobody there has claimed it. */
const UNCLAIMED: [name: string, sign: RegExp, andAlso?: RegExp][] = [
  ['GitHub Pages', /There isn(?:'|’|&#39;)t a GitHub Pages site here/i], ['Heroku', /herokucdn\.com\/error-pages\/no-such-app|<title>No such app<\/title>/i], ['Amazon S3', /<Code>NoSuchBucket<\/Code>/], ['Shopify', /Sorry, this shop is currently unavailable/i],
  ['Netlify', /Not Found - Request ID:/i], ['Azure', /404 Web Site not found/i], ['Surge', /^\s*project not found\s*$/i], ['Bitbucket', /<title>Repository not found<\/title>/i], ['Ghost', /The thing you were looking for is no longer here, or never was/i],
  ['Webflow', /The page you are looking for doesn(?:'|’)t exist or has been moved/i, /webflow/i], ['Railway', /The train has not arrived at the station/i], ['Fastly', /Fastly error: unknown domain/i], ['Pantheon', /The gods are wise, but do not know of the site which you seek/i],
  ['Cargo', /If you(?:'|’)re moving your domain away from Cargo/i], ['Tumblr', /Whatever you were looking for doesn(?:'|’)t currently exist at this address/i], ['Unbounce', /The requested URL was not found on this server/i, /unbounce/i],
];

/** Every other name under the domain that we can find, and what each one shows to somebody who just turns up. */
export async function addresses(out: Outside, site: Site): Promise<StepResult> {
  const n = new Notes('addresses');
  const { domain } = site;
  if (site.borrowed) return n.note(`Your address belongs to ${site.borrowed}, so there’s nothing else under it to look for.`).result();

  // If a name nobody could have chosen works, then every name does, and finding one tells us nothing.
  const [anything, listed] = await Promise.all([out.name(`fsc-${crypto.randomUUID().slice(0, 8)}.${domain}`, 'A'), certificates(out, domain)]);
  if (!listed) n.missed('We couldn’t read the public list of certificates just now, so we only tried the names people use most.');
  else if (!listed.whole) n.missed('Your domain has had more certificates than we read in one go, so there may be addresses we haven’t seen.');
  const catches = anything.answers.length > 0 || anything.alias.length > 0;
  if (catches) n.note('Every name under your domain leads somewhere, even ones nobody has set up. So we only looked at the names that have had a certificate.');

  const before = again(site, 'abandoned-address', 'test-open', 'new-address');
  const names = [...new Set([...before, ...(listed?.names ?? []), ...(catches ? [] : COMMON.map((c) => `${c}.${domain}`))])].filter((h) => plainHost(h) !== plainHost(site.host) && plainHost(h) !== domain);
  const looked = names.slice(0, 22);
  if (names.length > looked.length) n.missed(`Your domain has ${names.length} names under it. We looked at ${looked.length}.`);

  const places = (await each(looked, async (name) => ({ name, ...(await out.name(name, 'A')) }))).filter((p) => p.known);
  // Only against a whole list from before, or everything we happened to miss that time would look new.
  if (listed?.whole) n.facts.names = listed.names;
  const seen = site.before?.names;
  if (listed?.whole && seen) for (const p of places) { n.looked(`new-address:${p.name}`); if (p.answers.length && listed.names.includes(p.name) && !seen.includes(p.name)) n.problem('new-address', { key: p.name, place: p.name }); }
  const list: Address[] = [];
  const unsure: string[] = [];
  const gone = (name: string, where: string) => { list.push({ name, state: 'abandoned' }); n.problem('abandoned-address', { key: name, place: name, more: [where] }); };

  const live = places.filter((p) => {
    // It says "look over there", and there's nothing there.
    const target = p.alias.at(-1);
    if (!p.answers.length && target && domainOf(target) !== domain) { gone(p.name, companyBehind(target)); return false; }
    if (!p.answers.length) { n.looked(`abandoned-address:${p.name}`, `test-open:${p.name}`); return false; }
    return true;
  });
  const visited = live.slice(0, 13);
  if (live.length > visited.length) n.missed(`${live.length} addresses under your domain lead somewhere. We opened ${visited.length} of them.`);
  await each(visited, async (p) => {
    const safe = await out.ask(`https://${p.name}/`, { read: 40_000, patience: 6000 });
    const plain = safe.reply || safe.why === 'spent' ? safe : await out.ask(`http://${p.name}/`, { read: 40_000, patience: 5000 });
    if (plain.why === 'spent' || plain.why === 'refused') { unsure.push(p.name); return; }
    n.found(fromHosts(p.alias));
    const lost = plain.reply && UNCLAIMED.find(([, sign, andAlso]) => sign.test(plain.reply!.body) && (!andAlso || andAlso.test(plain.reply!.body)))?.[0];
    if (lost || plain.reply?.headers.get('x-vercel-error') === 'DEPLOYMENT_NOT_FOUND') { gone(p.name, lost || 'Vercel'); return; }
    n.looked(`abandoned-address:${p.name}`, `test-open:${p.name}`);
    const state = stateOf(plain);
    // A mail server's address isn't meant to open in a browser, so there's nothing wrong when it doesn't.
    if (state === 'dead' && /^(?:mail|smtp|imap|pop|mx|autodiscover|autoconfig|ftp|cpanel|webmail|webdisk|ns)\d*\./.test(p.name)) return;
    list.push({ name: p.name, state });
    const short = p.name.slice(0, -domain.length - 1);
    if (state === 'open' && PRIVATE.test(short)) n.problem('test-open', { key: p.name, place: p.name });
  });

  const dead = list.filter((a) => a.state === 'dead').map((a) => a.name).toSorted();
  if (!unsure.length && listed) n.looked('dead-addresses');
  if (dead.length) n.problem('dead-addresses', { more: dead });
  return n.result({ addresses: list.toSorted((a, b) => a.name.localeCompare(b.name)) });
}

function stateOf({ reply }: Outcome): Address['state'] {
  if (!reply || reply.status >= 500) return 'dead';
  if (turnedAway(reply)) return 'closed';
  if (reply.status >= 300 && reply.status < 400) return /login|signin|sign-in|auth|cloudflareaccess|\/wp-login/i.test(reply.headers.get('location') ?? '') ? 'closed' : 'moved';
  if (readPage(reply.body).tags.some((t) => t.name === 'input' && t.at.type?.toLowerCase() === 'password')) return 'closed';
  return reply.status < 400 ? 'open' : 'dead';
}

const companyBehind = (target: string) => fromHosts([target])[0]?.name ?? domainOf(target);

type Certificate = { id?: string; dns_names?: string[]; not_after?: string };
/** Every certificate that hasn't run out is on a public list, so the names on them are too. The list comes in pages, oldest first. */
async function certificates(out: Outside, domain: string): Promise<{ names: string[]; whole: boolean } | null> {
  const all: Certificate[] = [];
  let whole = false;
  for (let after = '', page = 0; page < 3 && !whole; page += 1) {
    const { reply } = await out.ask(`https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(domain)}&include_subdomains=true&expand=dns_names${after && `&after=${encodeURIComponent(after)}`}`, { read: 900_000, headers: out.certificateKey ? { authorization: `Bearer ${out.certificateKey}` } : {}, patience: 12_000 });
    const said = reply?.status === 200 ? readJson<Certificate[]>(reply.body) : null;
    if (!Array.isArray(said)) { if (!page) return null; break; }
    all.push(...said);
    after = String(said.at(-1)?.id ?? '');
    whole = !after || /rel="next";\s*results="false"/.test(reply!.headers.get('link') ?? '');
  }
  const names = all.toSorted((a, b) => (b.not_after ?? '').localeCompare(a.not_after ?? '')).flatMap((c) => c.dns_names ?? []).map((d) => String(d).toLowerCase());
  const under = [...new Set(names)].filter((d) => !d.startsWith('*.') && d.endsWith(`.${domain}`) && !d.startsWith('www.'));
  return { names: under.slice(0, 200), whole: whole && under.length <= 200 };
}
