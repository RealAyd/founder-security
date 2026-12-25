import type { StepResult } from '../../shared/watch/types.ts';
import { each, type Outside, readJson } from './outside.ts';
import { again, Notes, type Site } from './site.ts';

/** Words that usually mean information about people, or a way in. Reading a table's name is as close as we get to what's in it. */
const ABOUT_PEOPLE = new Set(`user profile customer client account member order booking payment invoice subscription message chat conversation contact lead address phone email student pupil patient parent child children
  employee staff driver instructor tutor token session secret credential password key document attachment upload application applicant enquiry inquiry waitlist newsletter subscriber submission lesson appointment reservation
  purchase transaction payout wallet feedback ticket log audit admin kyc passport licence license person people participant guest attendee donor donation signup registration response answer notification friend follower health
  medical prescription device call consent note refund cart checkout auth identity vehicle`.split(/\s+/));
/** user_profiles, userProfiles and UserProfile are all about users. blog_posts isn't about logs. */
export const aboutPeople = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z]+/)
  .some((w) => [w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ies$/, 'y')].some((x) => ABOUT_PEOPLE.has(x)));
const MOST_TABLES = 28;
const LIKELY = ['users', 'customers', 'orders', 'messages', 'profiles'];

/**
 * Asks the database the same question a stranger could, with only what the website hands to every visitor:
 * "may I read this?" It reads the yes or no, and never the records. It never tries to write anything.
 */
export async function data(out: Outside, site: Site): Promise<StepResult> {
  const n = new Notes('data');
  if (!site.leads) return n.missed('We couldn’t read your website’s code, and that’s how we find out which database it uses.', true).result();
  const { supabase, firebase, whole } = site.leads;
  if (!supabase && !firebase) {
    return (whole
      ? n.note('We didn’t see a Supabase or Firebase database in your website’s code, so there was nothing to ask. If your information is kept somewhere else, we can’t see it from outside.')
      : n.missed('We didn’t see a Supabase or Firebase database in the code we read, but there’s more code that we didn’t reach.')).result();
  }

  if (supabase) await askSupabase(n, out, { ...supabase, tables: [...new Set([...again(site, 'table-open'), ...supabase.tables])] });
  if (firebase) await askFirebase(n, out, { ...firebase, collections: [...new Set([...again(site, 'collection-open'), ...firebase.collections])] });
  n.note('We don’t check stored files, such as pictures and documents your customers upload. Look at who can open those yourself.');
  return n.result();
}

async function askSupabase(n: Notes, out: Outside, { host, key, tables }: { host: string; key: string; tables: string[] }) {
  const headers: Record<string, string> = { apikey: key, ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}) };
  if (!tables.length) n.missed('Your website uses Supabase, but its code doesn’t name any tables, so we had nothing to ask for. Check that Row Level Security is on for every table yourself.');

  const open: string[] = [];
  let quiet = 0;
  let empty = 0;
  let refused = 0;
  // The ones most likely to matter go first, in case there are more than we can ask about.
  const asked = tables.toSorted((a, b) => Number(aboutPeople(b)) - Number(aboutPeople(a))).slice(0, MOST_TABLES);
  await each(asked, async (table) => {
    // HEAD asks how the answer would look, without the answer itself.
    const { reply } = await out.ask(`https://${host}/rest/v1/${encodeURIComponent(table)}?select=*&limit=1`, { method: 'HEAD', headers });
    if (!reply || reply.status >= 500 || reply.status === 429) { quiet += 1; return; }
    if (reply.status === 401 || reply.status === 403) refused += 1;
    const readable = (reply.status === 200 || reply.status === 206) && /^\d+-\d+\//.test(reply.headers.get('content-range') ?? '');
    if (reply.status === 200 && !readable) empty += 1;
    if (!aboutPeople(table)) { if (readable) open.push(table); return; }
    n.looked(`table-open:${table}`);
    if (readable) n.problem('table-open', { key: table, place: table });
  });
  if (tables.length > asked.length) n.missed(`Your website’s code names ${tables.length} tables. We asked about ${asked.length} of them.`);
  if (quiet) n.missed(`Your database didn’t answer about ${quiet === 1 ? 'one table' : `${quiet} tables`}.`);
  else if (asked.length) n.looked('tables-public');
  if (open.length) n.problem('tables-public', { more: open.toSorted() });
  if (empty) n.note(`${empty === 1 ? 'One table' : `${empty} tables`} showed strangers nothing. Either ${empty === 1 ? 'it’s' : 'they’re'} protected, or there’s nothing in ${empty === 1 ? 'it' : 'them'} yet. We can’t tell which, so check that Row Level Security is on.`);
  if (refused && refused === asked.length) n.note('Your database turned down every question we asked. That’s what should happen to a stranger.');

  const { reply } = await out.ask(`https://${host}/auth/v1/settings`, { headers, read: 8000 });
  const settings = reply?.status === 200 ? readJson<{ external?: { email?: boolean }; disable_signup?: boolean; mailer_autoconfirm?: boolean }>(reply.body) : null;
  if (typeof settings?.mailer_autoconfirm !== 'boolean') return;
  n.looked('signup-unconfirmed');
  if (settings.mailer_autoconfirm && settings.external?.email && !settings.disable_signup) n.problem('signup-unconfirmed');
}

async function askFirebase(n: Notes, out: Outside, { project, key, database, collections }: { project: string; key: string; database: string; collections: string[] }) {
  if (database) {
    // The answer is only looked at for its number. What comes with it is thrown away unread.
    const { reply } = await out.ask(`https://${database}/.json?shallow=true`);
    if (!reply || reply.status >= 500) n.missed('Your Firebase Realtime Database didn’t answer.');
    else { n.looked('database-open'); if (reply.status === 200) n.problem('database-open', { place: database }); }
  }
  const asked = [...new Set([...collections.filter(aboutPeople), ...LIKELY])].slice(0, 10);
  let quiet = false;
  await each(asked, async (name) => {
    const { reply } = await out.ask(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/${encodeURIComponent(name)}?pageSize=1${key ? `&key=${encodeURIComponent(key)}` : ''}`);
    if (!reply || reply.status >= 500 || reply.status === 429) { quiet = true; return; }
    n.looked(`collection-open:${name}`);
    if (reply.status === 200) n.problem('collection-open', { key: name, place: name });
  });
  if (quiet) n.missed('Firestore didn’t answer all of our questions.');
}
