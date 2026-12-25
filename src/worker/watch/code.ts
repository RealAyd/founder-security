import type { Severity } from '../../shared/watch/types.ts';
import { readJson } from './outside.ts';

/*
 * Reads the code a website sends to every browser. What a secret key looks like is public: each company
 * publishes it, so that people can search for their own. We tell the owner which kind we saw and in which
 * file. The key itself is never kept, shown, logged or tried.
 */
export type Hit = { what: string; service: string; value: string; severity: Severity };
type Kind = { sign: RegExp; what: string; service: string; severity?: Severity; when?: (value: string, around: string) => boolean };

/** The middle part of a token says what it's for. Reading that doesn't use it. */
export const readToken = (token: string): { role?: string; ref?: string } | null => {
  try { return readJson(atob(token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/'))); } catch { return null; }
};
/** Words people use where a real password would go. */
const MADE_UP = /^(?:pass(?:word)?|pwd|secret|user(?:name)?|x+|\*+|\.+|your.*|example|test|changeme|<.*|\$.*|%.*|\{.*)$/i;

const KINDS: Kind[] = [
  { sign: /\bsk_live_[0-9a-f]{40}\b/g, what: 'A Paystack secret key', service: 'Paystack' },
  { sign: /\b(?:sk_live_(?:51[0-9A-Za-z]{60,}|[0-9A-Za-z]{24}\b)|rk_live_[0-9A-Za-z]{20,})/g, what: 'A Stripe secret key', service: 'Stripe' },
  { sign: /\bsk_live_[0-9A-Za-z]{30,}/g, what: 'A Clerk secret key', service: 'Clerk' },
  { sign: /\bsk_test_[0-9A-Za-z]{20,}/g, what: 'A secret key for testing', service: 'the service it belongs to', severity: 'medium' },
  { sign: /\bsk-ant-(?:api|admin)\d\d-[\w-]{20,}/g, what: 'A Claude (Anthropic) key', service: 'Anthropic' },
  { sign: /\bsk-(?:proj|svcacct|admin)-[\w-]{20,}|\bsk-[0-9A-Za-z]{20}T3BlbkFJ[0-9A-Za-z]{20}/g, what: 'An OpenAI key', service: 'OpenAI' },
  { sign: /\bAKIA[0-9A-Z]{16}\b/g, what: 'An Amazon Web Services key', service: 'AWS', when: (_, around) => /["'`][0-9A-Za-z/+]{40}["'`]/.test(around) },
  // Some libraries carry the first line of a key, to recognise one by. A real key has the rest of it too.
  { sign: /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----(?:\\r|\\n|\s)*[0-9A-Za-z+/=]{40,}/g, what: 'A private key', service: 'the service it belongs to' },
  { sign: /\bgh[pousr]_[0-9A-Za-z]{36,}|\bgithub_pat_[0-9A-Za-z_]{60,}/g, what: 'A GitHub key', service: 'GitHub' },
  { sign: /\bxox[abprs]-[0-9A-Za-z-]{20,}/g, what: 'A Slack key', service: 'Slack' },
  { sign: /hooks\.slack\.com\/services\/T[0-9A-Z]{6,}\/B[0-9A-Z]{6,}\/[0-9A-Za-z]{20,}/g, what: 'A Slack address that posts to your channel', service: 'Slack', severity: 'high' },
  { sign: /discord(?:app)?\.com\/api\/webhooks\/\d{15,}\/[\w-]{50,}/g, what: 'A Discord address that posts to your channel', service: 'Discord', severity: 'high' },
  { sign: /\bSG\.[\w-]{16,}\.[\w-]{30,}/g, what: 'A SendGrid key', service: 'SendGrid' },
  { sign: /\bre_[0-9A-Za-z]{8}_[0-9A-Za-z]{20,}/g, what: 'A Resend key', service: 'Resend' },
  { sign: /\bsb_secret_[\w-]{20,}/g, what: 'A Supabase secret key', service: 'Supabase' },
  { sign: /\beyJ[\w-]{8,}\.eyJ[\w-]{20,}\.[\w-]{20,}/g, what: 'A Supabase service key', service: 'Supabase', when: (value) => readToken(value)?.role === 'service_role' },
  { sign: /\bFLWSECK-[0-9A-Za-z]{20,}-X\b/g, what: 'A Flutterwave secret key', service: 'Flutterwave' },
  { sign: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?):\/\/[^\s:"'`<>{}$/]*:[^\s@"'`<>{}$]{3,}@[\w.-]+/g, what: 'Your database’s address and password', service: 'your database', when: (value) => { const [, pass = '', at = ''] = /:\/\/[^:]*:([^@]*)@(.*)$/.exec(value) ?? []; return !MADE_UP.test(pass) && !/^(?:localhost|127\.|host\b|example\.)/i.test(at); } },
  { sign: /\bshp(?:at|ca|pa|ss)_[0-9a-fA-F]{32}/g, what: 'A Shopify key', service: 'Shopify' },
  { sign: /\bnpm_[0-9A-Za-z]{36}\b/g, what: 'An npm key', service: 'npm' },
  { sign: /\bhf_[0-9A-Za-z]{30,}/g, what: 'A Hugging Face key', service: 'Hugging Face' },
  { sign: /\bgsk_[0-9A-Za-z]{40,}/g, what: 'A Groq key', service: 'Groq' },
  { sign: /\bxai-[0-9A-Za-z]{60,}/g, what: 'An xAI key', service: 'xAI' },
  { sign: /\br8_[0-9A-Za-z]{36,}/g, what: 'A Replicate key', service: 'Replicate' },
  { sign: /\bwhsec_[0-9A-Za-z+/=]{28,}/g, what: 'A key that proves messages come from Stripe or another service', service: 'the service it belongs to', severity: 'high' },
  { sign: /\bpat[0-9A-Za-z]{14}\.[0-9a-f]{64}\b/g, what: 'An Airtable key', service: 'Airtable' },
  { sign: /\bntn_[0-9A-Za-z]{40,}/g, what: 'A Notion key', service: 'Notion' },
  { sign: /\blin_api_[0-9A-Za-z]{32,}/g, what: 'A Linear key', service: 'Linear' },
  { sign: /\b\d{8,10}:AA[\w-]{33}\b/g, what: 'A Telegram bot key', service: 'Telegram' },
  { sign: /\bkey-[0-9a-f]{32}\b/g, what: 'A Mailgun key', service: 'Mailgun', when: (_, around) => /mailgun/i.test(around) },
];

/** Which secret, if any, is at this exact spot. Others can be right beside it, and they have spots of their own. */
function secretAt(code: string, spot: number): Hit | null {
  const from = Math.max(0, spot - 60);
  const near = code.slice(from, spot + 700);
  const at = spot - from;
  for (const k of KINDS) {
    const value = [...near.matchAll(k.sign)].find((m) => m.index <= at && m.index + m[0].length > at)?.[0];
    if (value && (!k.when || k.when(value, code.slice(Math.max(0, spot - 400), spot + 500)))) return { what: k.what, service: k.service, value, severity: k.severity ?? 'critical' };
  }
  return null;
}

export type Practice = { service: 'Stripe' | 'Paystack' | 'Clerk'; live: boolean };
/** The public half of a payments or sign-in key says whether it's the practice one. */
function practice(mode: string, rest: string): Practice {
  let service: Practice['service'] = 'Stripe';
  if (/^[0-9a-f]{40}$/.test(rest)) service = 'Paystack';
  else if (!rest.startsWith('51')) { try { if (atob(rest.replace(/[$=]+$/, '')).endsWith('$')) service = 'Clerk'; } catch { /* It isn't one of Clerk's, which are a web address in disguise. */ } }
  return { service, live: mode === 'live' };
}

/**
 * Everything we look for has one of a few uncommon characters in it or beside it, so a single pass that only
 * stops at those is about ten times quicker than trying every pattern at every letter. A website's code can be
 * more than a million letters long, and we have a few thousandths of a second for it.
 */
const SPOTS = new RegExp([
  /[_-](?<=(?:[sr]k_live|[sp]k_test|pk_live|sk-ant|sk-proj|sk-svcacct|sk-admin|gh[pousr]|github_pat|xox[abprs]|\bre|sb_secret|sb_publishable|FLWSECK|shpat|shpca|shppa|shpss|\bnpm|\bhf|gsk|xai|\br8|whsec|\bntn|lin_api|\bkey|PRIVATE KEY)[_-])/,
  /\.(?=supabase\.co|from\(["'`]|collection\(["'`]|eyJ|next=\{v|js["'`])/,
  /["'` =](?=AKIA|AIza|SG\.|pat[0-9A-Za-z]{14}\.|\d{8,10}:AA|sk-[0-9A-Za-z]{20}T3)/,
  /:\/\//,
  /\/[*/]!/,
].map((r) => r.source).join('|'), 'g');
/** More than this in one file, and it's somebody's idea of a joke. A look for a key costs far more than a spot does, and real code needs about ten. */
const MOST = 6000;
const LOOKS = 300;

export type CodeFound = {
  secrets: Hit[]; google: boolean; gemini: boolean; practice: Practice[];
  /** Web addresses, without the https://. */
  addresses: string[]; tables: string[]; collections: string[];
  /** Supabase projects by name, and the public keys that go with them. */
  projects: string[]; tokens: string[]; publishable: string;
  /** Files that are only fetched when somebody opens another page. */
  later: string[];
  /** The first words of each library's own note about itself. */
  banners: string[]; next: string;
  /** We got to the end. */
  whole: boolean;
};

const at = (pattern: RegExp, code: string, from: number): RegExpExecArray | null => { pattern.lastIndex = from; return pattern.exec(code); };
const PUBLIC_HALF = /pk_(test|live)_([0-9A-Za-z=$]{20,200})/y;
const PUBLISHABLE = /sb_publishable_[\w-]{20,80}/y;
const TABLE = /\.(from|collection)\(\s*["'`]([a-z_][\w-]{0,62})["'`]\s*\)/iy;
const ADDRESS = /:\/\/((?:[a-z0-9_-]+\.)+[a-z]{2,}(?:\/[\w./@-]{0,60})?)/iy;
const NEXT = /\.next=\{version:"(\d+\.\d+\.\d+)/y;
const LATER = /["'`(]\/?((?:_next\/static\/chunks|assets|static\/js)\/[\w./()[\]%@~-]{1,140}\.)$/;
const TOKEN = /eyJ[\w-]{8,400}\.eyJ[\w-]{20,600}\.[\w-]{20,200}/;

export function readCode(code: string): CodeFound {
  const secrets = new Map<string, Hit>();
  const sets = { addresses: new Set<string>(), tables: new Set<string>(), collections: new Set<string>(), projects: new Set<string>(), tokens: new Set<string>(), later: new Set<string>() };
  const add = (set: Set<string>, value: string, most: number) => { if (set.size < most) set.add(value); };
  const halves = new Map<string, Practice>();
  const banners: string[] = [code.slice(0, 300)];
  let google = false;
  let publishable = '';
  let next = '';
  let seen = 0;
  let looks = 0;
  const secret = (...spots: number[]) => {
    looks += 1;
    if (secrets.size >= 20 || looks > LOOKS) return;
    for (const i of spots) { const hit = secretAt(code, i); if (hit) { secrets.set(hit.value, hit); return; } }
  };

  for (const spot of code.matchAll(SPOTS)) {
    if ((seen += 1) > MOST) break;
    const i = spot.index;
    const first = spot[0][0]!;
    if (first === '/') { if (banners.length < 60) banners.push(code.slice(i, i + 200)); continue; }
    if (first === '.') {
      const after = code[i + 1];
      if (after === 's') { const ref = /[a-z0-9]{20}$/.exec(code.slice(Math.max(0, i - 20), i))?.[0]; if (ref) add(sets.projects, ref, 5); }
      else if (after === 'j') { const name = LATER.exec(code.slice(Math.max(0, i - 170), i + 1))?.[1]; if (name) add(sets.later, `/${name}js`, 60); }
      else if (after === 'n') next ||= at(NEXT, code, i)?.[1] ?? '';
      else if (after === 'e') {
        const from = Math.max(0, i - 420);
        const token = TOKEN.exec(code.slice(from, i + 820).slice(Math.max(0, code.slice(from, i).lastIndexOf('eyJ'))))?.[0];
        if (token) add(sets.tokens, token, 10);
        secret(i);
      } else {
        const named = at(TABLE, code, i);
        if (named?.[1] === 'collection') add(sets.collections, named[2]!, 40);
        // Several other things are spelled ".from(", and files are kept somewhere else.
        else if (named && !/(?:Array|Buffer|storage|Observable|String|Uint8Array)$/.test(code.slice(Math.max(0, i - 12), i))) add(sets.tables, named[2]!, 60);
      }
      continue;
    }
    if (first === ':') {
      const address = at(ADDRESS, code, i)?.[1];
      if (address) add(sets.addresses, address, 600);
      // An address can be a secret in itself: a database with its password, or one that posts to a private channel.
      if (!/(?:sql|gres|mongodb|srv|rediss?)$/.test(code.slice(Math.max(0, i - 11), i)) && !/^(?:hooks\.slack|discord)/.test(address ?? '')) continue;
      secret(i, i + 12);
      continue;
    }
    if (code.startsWith('AIza', i + 1)) { google = true; continue; }
    if (first === '_') {
      const half = at(PUBLIC_HALF, code, i - 7);
      if (half) { const p = practice(half[1]!, half[2]!); halves.set(`${p.service}${p.live}`, p); continue; }
      const open = publishable ? null : at(PUBLISHABLE, code, i - 14);
      if (open) { publishable = open[0]; continue; }
    }
    secret(first === '_' || first === '-' ? i : i + 1);
  }
  return {
    secrets: [...secrets.values()], google, gemini: google && [...sets.addresses].some((a) => a.startsWith('generativelanguage.googleapis.com')), practice: [...halves.values()],
    addresses: [...sets.addresses], tables: [...sets.tables], collections: [...sets.collections], projects: [...sets.projects], tokens: [...sets.tokens], publishable, later: [...sets.later], banners, next, whole: seen <= MOST && looks <= LOOKS && secrets.size < 20,
  };
}
