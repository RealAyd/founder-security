import { eq, inArray, sql } from 'drizzle-orm';
import { servicesAt } from '../../shared/catalogue/domains.ts';
import { addDays, dayOf } from '../../shared/dates.ts';
import { type Breach, type Hacked, readBreach } from '../../shared/personal/breaches.ts';
import * as t from '../db/schema.ts';
import type { AppEnv } from '../env.ts';
import { connect, type Db } from '../lib/http.ts';
import type { Statement } from '../lib/write.ts';
import { Outside, readJson } from '../watch/outside.ts';

/**
 * The public list of companies that have been hacked, kept by Have I Been Pwned. We hold a copy, so that somebody
 * looking for a company asks us and not them. This part of their service needs no key.
 */
export const API = 'https://haveibeenpwned.com/api/v3';
/** They turn away anything that doesn't say plainly what it is. */
export const WHO = { 'user-agent': 'FounderSecurity' };

/** Adds to our copy, or brings what's there up to date. The whole list goes in as one value, so it's one statement however long it gets. */
export const keep = (db: Db, list: Breach[]): Statement => {
  const fresh = (column: string) => sql.raw(`excluded.${column}`);
  return db.insert(t.breaches).select(sql`
    select value->>'name', value->>'title', value->>'domain', value->>'on', value->>'added', value->>'people', value->'kinds', value->>'source', value->>'sure', value->>'quiet', 0
    from json_each(${JSON.stringify(list)}) where true`).onConflictDoUpdate({
    target: t.breaches.name,
    set: { title: fresh('title'), domain: fresh('domain'), on: fresh('happened_on'), added: fresh('added_at'), people: fresh('people'), kinds: fresh('kinds'), source: fresh('source'), sure: fresh('sure'), quiet: fresh('quiet') },
  });
};
/** What somebody gets to see. Whether we've compared it with anything is our own business. */
export const shown = ({ name, title, domain, on, added, people, kinds, source, sure, quiet }: typeof t.breaches.$inferSelect): Breach => ({ name, title, domain, on, added, people, kinds, source, sure, quiet });

export const haveList = async (db: Db) => (await db.select({ name: t.breaches.name }).from(t.breaches).where(eq(t.breaches.compared, true)).limit(1)).length > 0;

/**
 * Brings our copy up to date. Reading the whole list takes more than half of what Cloudflare's free plan allows one
 * run, so we ask for the newest name first, and only go on when we haven't got it. It's never done alongside anything else.
 */
export async function refreshList(env: AppEnv): Promise<'same' | 'new' | 'couldnt'> {
  const db = connect(env.DB);
  const outside = new Outside(env, 2);
  const ask = async (path: string, read: number) => {
    const { reply } = await outside.ask(`${API}${path}`, { headers: WHO, read });
    return reply?.status === 200 ? readJson<unknown>(reply.body) : null;
  };
  const newest = readBreach(await ask('/latestbreach', 20_000));
  if (!newest) return 'couldnt';
  const [had] = await db.select({ compared: t.breaches.compared }).from(t.breaches).where(eq(t.breaches.name, newest.name));
  if (had?.compared) return 'same';

  const all = await ask('/breaches', 4_000_000);
  const list = Array.isArray(all) ? all.map(readBreach).filter((b) => b !== null) : [];
  if (!list.length) return 'couldnt';
  const first = !(await haveList(db));
  await db.batch([keep(db, list)] as [Statement]);
  // The first time, everything on it is old news. After that, whatever's been added may be about an account somebody keeps with us.
  if (first) await db.update(t.breaches).set({ compared: true });
  else await compare(db);
  console.log(JSON.stringify({ event: 'hacked_companies', known: list.length }));
  return 'new';
}

/** Marks the accounts that are with a company that's just been added. The morning's work then turns that into a task, and tells the people who run the business. */
async function compare(db: Db) {
  const added = await db.select().from(t.breaches).where(eq(t.breaches.compared, false)).limit(500);
  if (!added.length) return;
  const news = added.filter((b) => b.source === 'company').flatMap((b) => {
    const { name, title, domain, on, kinds } = b;
    const hacked = (sure: boolean): Hacked => ({ name, title, domain, on, kinds, sure });
    // By its web address when it's a service we know. An account somebody typed in only has a name to go by, and that could be another company.
    return [...servicesAt(domain).map((service) => ({ service, title: '', hacked: hacked(true) })), { service: '', title: title.toLowerCase(), hacked: hacked(false) }];
  });
  const list = JSON.stringify(news);
  const about = sql`(j.value->>'service' = ${t.assets.serviceId} or (${t.assets.serviceId} is null and j.value->>'title' = lower(trim(${t.assets.name}))))`;
  const names = JSON.stringify(added.map((b) => b.name));
  await db.batch([
    db.update(t.assets).set({ hacked: sql`(select j.value->'hacked' from json_each(${list}) j where ${about} order by j.value->'hacked'->>'on' desc limit 1)` }).where(sql`exists (select 1 from json_each(${list}) j where ${about})`),
    // As if it hadn't been looked at today, so the next run or the next visit does it again.
    db.update(t.businesses).set({ syncedOn: sql`min(${t.businesses.syncedOn}, ${addDays(dayOf(), -1)})` }).where(sql`${t.businesses.id} in (select ${t.assets.businessId} from ${t.assets} where ${t.assets.hacked}->>'name' in (select value from json_each(${names})))`),
    db.update(t.breaches).set({ compared: true }).where(inArray(t.breaches.name, sql`(select value from json_each(${names}))`)),
  ]);
}

const AT_MOST = 8;
/** Companies with these letters in their name or web address. The closest first, then the ones that lost the most people's details. */
export async function findCompanies(db: Db, typed: string): Promise<Breach[]> {
  // People write "my fitness pal" for MyFitnessPal, so gaps don't count.
  const words = typed.toLowerCase().replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/.*$/, '').replace(/[\s-]/g, '');
  if (!words) return [];
  const [title, domain] = [sql`replace(replace(lower(${t.breaches.title}), ' ', ''), '-', '')`, sql`replace(${t.breaches.domain}, '-', '')`];
  const rows = await db.select().from(t.breaches).where(sql`instr(${title}, ${words}) > 0 or instr(${domain}, ${words}) > 0`)
    .orderBy(sql`(${title} = ${words} or ${domain} = ${words} or instr(${domain}, ${`${words}.`}) = 1) desc, instr(${title}, ${words}) = 1 desc, ${t.breaches.people} desc`).limit(AT_MOST);
  return rows.map(shown);
}
