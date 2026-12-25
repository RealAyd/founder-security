import { addDays, dayOf } from '../../shared/dates.ts';
import type { Facts, StepResult } from '../../shared/watch/types.ts';
import { fromHosts, fromMail, fromNameservers, fromRegistrar, fromText, MAIL_KEYS } from './known.ts';
import { each, type Outside, readJson } from './outside.ts';
import { Notes, type Site, tidy } from './site.ts';

/** The registries we ask directly. For every other ending, rdap.org knows who to ask. */
const REGISTRIES: Record<string, string> = {
  com: 'https://rdap.verisign.com/com/v1/domain/', net: 'https://rdap.verisign.com/net/v1/domain/', uk: 'https://rdap.nominet.uk/uk/domain/', org: 'https://rdap.publicinterestregistry.org/rdap/domain/',
  app: 'https://pubapi.registry.google/rdap/domain/', dev: 'https://pubapi.registry.google/rdap/domain/', io: 'https://rdap.identitydigital.services/rdap/domain/',
};
/** Country endings that use the same transfer lock as .com does. In the others, such as .uk, a domain moves in another way. */
const LOCKS = new Set(['io', 'ai', 'co', 'me', 'tv', 'cc']);

type Registration = { status?: string[]; events?: { eventAction?: string; eventDate?: string }[]; entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, unknown][]] }[] };
/** Hundreds of registries answer, and not every one of them keeps to the shape it should. */
const list = <T>(of: T[] | undefined): T[] => (Array.isArray(of) ? of.filter(Boolean) : []);

async function registration(out: Outside, domain: string): Promise<Registration | null> {
  let at = `${REGISTRIES[domain.split('.').at(-1)!] ?? 'https://rdap.org/domain/'}${domain}`;
  for (let hop = 0; hop < 3; hop += 1) {
    const { reply } = await out.ask(at, { headers: { accept: 'application/rdap+json, application/json' }, read: 100_000 });
    const next = reply && reply.status >= 300 && reply.status < 400 ? reply.headers.get('location') : null;
    if (!next) return reply?.status === 200 ? readJson<Registration>(reply.body) : null;
    at = next;
  }
  return null;
}

/** When the domain runs out, whether it can be taken away, and whether anybody can send email that looks like it's from here. */
export async function records(out: Outside, site: Site, today = dayOf()): Promise<StepResult> {
  const n = new Notes('records');
  const { host, domain } = site;
  const [four, six] = await Promise.all([out.name(host, 'A'), out.name(host, 'AAAA')]);
  if (four.known && six.known) {
    n.looked('no-address');
    // Some domains are only used with www. in front, and that's the one people reach.
    if (!four.answers.length && !six.answers.length && !(await out.name(`www.${host}`, 'A')).answers.length) n.problem('no-address');
  }
  n.found(fromHosts([...four.alias, ...four.answers]));

  if (site.borrowed) {
    n.problem('borrowed-address', { place: site.borrowed }).note(`The domain and email records for ${site.borrowed} belong to the company that runs it, so we left those out.`);
    return n.result();
  }
  n.looked('borrowed-address');

  const [paper, ns, mx, txt, policy, ...keys] = await Promise.all([
    registration(out, domain), out.name(domain, 'NS'), out.name(domain, 'MX'), out.name(domain, 'TXT'), out.name(`_dmarc.${domain}`, 'TXT'), ...MAIL_KEYS.map(([name, type]) => out.name(`${name}.${domain}`, type)),
  ]);

  readRegistration(n, paper, domain, today);

  /* Who runs the records, and where the email goes. Only a change from what the owner has already seen is worth a word. */
  const nameservers = ns.answers.toSorted();
  const mail = mx.answers.map((m) => m.split(/\s+/)[1] ?? '').filter(Boolean).toSorted();
  if (ns.known && nameservers.length) {
    n.facts.nameservers = nameservers;
    n.looked('nameservers-changed').found(fromNameservers(nameservers));
    changed(n, 'nameservers-changed', site.before?.nameservers, nameservers);
  }
  if (mx.known && mx.exists) {
    n.facts.mail = mail;
    n.looked('mail-changed', 'mail-dead').found(fromMail(mail));
    changed(n, 'mail-changed', site.before?.mail, mail);
    const there = await each(mail.slice(0, 5), async (m) => { const [a, b] = [await out.name(m, 'A'), await out.name(m, 'AAAA')]; return !a.known || !b.known || a.answers.length > 0 || b.answers.length > 0; });
    if (mail.length && !there.some(Boolean)) n.problem('mail-dead', { place: mail.slice(0, 3).join(', ') });
  }

  const silent = mx.known && !mail.length ? ['no-email'] : [];
  if (txt.known) {
    n.looked('no-spf', 'spf-open', 'spf-twice').found(fromText(txt.answers));
    const lists = txt.answers.filter((t) => /^v=spf1(?:\s|$)/i.test(t));
    if (!lists.length) n.problem('no-spf', { more: silent, severity: silent.length ? 'low' : 'medium' });
    else if (lists.length > 1) n.problem('spf-twice');
    else if (/\s\+?all\b/i.test(lists[0]!)) n.problem('spf-open');
  }
  if (policy.known) {
    n.looked('no-dmarc', 'dmarc-broken', 'dmarc-watching');
    const said = policy.answers.filter((t) => /^v=DMARC1\b/i.test(t));
    const asks = /;\s*p\s*=\s*(none|quarantine|reject)\b/i.exec(said[0] ?? '')?.[1]?.toLowerCase();
    // The record covers the whole domain, so it's the domain we name and not, say, www.
    if (!said.length) n.problem('no-dmarc', { place: domain, more: silent });
    else if (said.length > 1) n.problem('dmarc-broken', { more: ['twice'] });
    else if (!asks) n.problem('dmarc-broken', { more: ['mistake'] });
    else if (asks === 'none') n.problem('dmarc-watching');
  }
  n.found(MAIL_KEYS.filter(([, , sign], i) => keys[i]!.answers.some((a) => sign.test(a))).map(([, , , service]) => ({ ...service, how: 'named' })));
  if (![ns, mx, txt, policy].every((r) => r.known)) n.missed('We couldn’t read some of your domain’s records just now.');
  return n.result();
}

function readRegistration(n: Notes, paper: Registration | null, domain: string, today: string) {
  const ends = String(list(paper?.events).find((e) => e.eventAction === 'expiration')?.eventDate ?? '').slice(0, 10);
  const company = list(list(paper?.entities).find((e) => list(e.roles).includes('registrar'))?.vcardArray?.[1]).find((v) => v[0] === 'fn')?.[3];
  if (!paper) { n.missed('The registry for your domain didn’t tell us when it runs out. Look it up where you bought it.'); return; }

  const registrar = typeof company === 'string' && company ? fromRegistrar(tidy(company, 80)) : null;
  if (registrar) { n.found([registrar]); n.facts.registrar = tidy(registrar.name, 60); }
  const status = list(paper.status).map((s) => String(s).toLowerCase());
  const who = registrar?.name ?? '';
  n.looked('domain-suspended');
  if (status.some((s) => /\bhold$|^redemption period$|^pending delete$/.test(s))) n.problem('domain-suspended', { more: [who] });

  const ending = domain.split('.').at(-1)!;
  if (status.length && (ending.length > 2 || LOCKS.has(ending))) {
    n.looked('domain-unlocked');
    if (!status.some((s) => s.endsWith('transfer prohibited'))) n.problem('domain-unlocked', { more: [who] });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ends)) { n.missed('The registry for your domain doesn’t say when it runs out. Look it up where you bought it.'); return; }
  n.facts.expiresOn = ends;
  n.looked('domain-expiry');
  if (ends > addDays(today, 60)) return;
  n.problem('domain-expiry', { place: ends, more: [who, ends < today ? 'past' : 'soon'], severity: ends <= addDays(today, 7) ? 'critical' : ends <= addDays(today, 30) ? 'high' : 'medium' });
}

function changed(n: Notes, rule: 'nameservers-changed' | 'mail-changed', before: Facts['mail'], now: string[]) {
  if (!before?.length || before.join() === now.join()) return;
  n.problem(rule, { place: now.join(', ') || 'nowhere', more: [before.join(', ')] });
}
