import type { z } from 'zod';
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from './catalogue/categories.ts';
import { SERVICES } from './catalogue/services.ts';
import { type assetListInput, CRITICALITY, RECOVERY, STORAGE, TWO_STEP } from './model.ts';
import { findSecrets } from './secret-guard.ts';

/*
 * Reads a spreadsheet of accounts in the browser. The file itself is never sent
 * anywhere. One with a password column, like the export from a password manager,
 * is refused before a single row is looked at.
 */
export type ImportItem = z.input<typeof assetListInput>['items'][number] & { name: string };
export type Import = { ok: true; items: ImportItem[]; already: string[]; unread: string[]; undated: string[] } | { ok: false; message: string };

/** Commas, semicolons or tabs, with quoted cells that may contain any of them. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.slice(0, source.search(/\r|\n|$/));
  const comma = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch; else if (source[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (ch === '"' && !cell.trim()) { cell = ''; quoted = true; } else if (ch === comma) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

const FORBIDDEN = /pass(?!key)|secret|\bpin\b|otp|\btoken|(api|private|access|signing|licen[cs]e)[ _-]?key|(recovery|backup|security)[ _-]?codes?|\bcv[vc]\b|card[ _-]?num|seed|credential/i;
const COLUMNS = {
  name: /^(account|account name|name|title|asset)$/i,
  service: /^(service|service name|provider|platform|supplier|app|tool)$/i,
  category: /^(category|type|kind)$/i,
  owner: /^(owner|account owner|owned by|held by)$/i,
  twoStep: /^(two-step sign-in|two-step|2fa|mfa|two-factor.*|multi-factor.*)$/i,
  recovery: /^recovery$/i,
  recoveryContact: /^recovery contact$/i,
  storage: /^(sign-in kept|where the sign-in is kept)$/i,
  criticality: /^(importance|criticality|priority)$/i,
  renewsOn: /^(renewal date|renewal|renews|renews on|expiry|expires|expiry date)$/i,
  notes: /^(notes?|comments?|description)$/i,
} as const;
type Column = keyof typeof COLUMNS;

const same = (a: string, b: string) => a.toLowerCase().replaceAll(/[^a-z0-9]/g, '') === b.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
const YES = /^(yes|y|on|true|enabled|done)$/i;
const NO = /^(no|n|off|false|disabled)$/i;
const keyFor = <T extends Record<string, string>>(labels: T, value: string) => (Object.keys(labels) as (keyof T & string)[]).find((k) => same(labels[k]!.split(':')[0]!, value) || same(k, value));

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** 2027-03-15, 15/03/2027 or 15 March 2027. The day comes before the month, as in the UK. */
function dayFrom(value: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value);
  const british = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  const words = /^(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z]{3})[a-z]*,?[ -](\d{4})$/i.exec(value);
  const [y, m, d] = iso ? iso.slice(1) : british ? [british[3], british[2], british[1]] : words ? [words[3], String(MONTHS.indexOf(words[2]!.toLowerCase()) + 1), words[1]] : [];
  if (!y || !m || !d) return null;
  const day = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  // Rejects dates that don't exist, such as 31 February, which would otherwise roll over into March.
  const at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : null;
}

function ownerFrom(value: string): Pick<ImportItem, 'owner'> & { said?: string } {
  if (!value || /^(not sure|unknown|\?)$/i.test(value)) return { owner: 'unknown' };
  if (/^(the )?(business|company|limited company|us|we)$/i.test(value)) return { owner: 'business' };
  if (/^(me|myself|founder|a founder( personally)?)$/i.test(value)) return { owner: 'founder' };
  if (/^(someone else|other)$/i.test(value)) return { owner: 'other' };
  // A name on its own doesn't say whether they work for the business, so it stays a question.
  return { owner: 'unknown', said: value };
}

export function readRegister(text: string, existing: string[]): Import {
  const [header, ...rows] = parseCsv(text);
  if (!header || !rows.length) return { ok: false, message: 'That file is empty, or it isn’t a CSV file. In your spreadsheet, choose “Download” or “Save as”, then CSV.' };
  const banned = header.find((h) => FORBIDDEN.test(h));
  if (banned) return { ok: false, message: `This file has a column called “${banned}”. We never want passwords, keys or codes, so we haven’t read it and nothing has been sent. Take that column out and try again. If the file came from a password manager, delete it once you’ve finished.` };

  const at = Object.fromEntries((Object.keys(COLUMNS) as Column[]).map((c) => [c, header.findIndex((h) => COLUMNS[c].test(h))])) as Record<Column, number>;
  if (at.name < 0 && at.service < 0) return { ok: false, message: 'We couldn’t find a column of names. Give one column the heading “Account” and try again.' };
  const read = (row: string[], c: Column) => (at[c] < 0 ? '' : (row[at[c]] ?? ''));

  const items: ImportItem[] = [];
  const already: string[] = [];
  const undated: string[] = [];
  const seen = new Set(existing.map((n) => n.toLowerCase()));
  for (const [i, row] of rows.entries()) {
    const [secret] = row.flatMap((v) => findSecrets(v));
    if (secret) return { ok: false, message: `Row ${i + 2} looks like it contains ${secret.label}. Take it out and try again. Nothing has been sent.` };
    const name = (read(row, 'name') || read(row, 'service')).slice(0, 80);
    if (!name) continue;
    if (seen.has(name.toLowerCase())) { already.push(name); continue; }
    seen.add(name.toLowerCase());
    const service = SERVICES.find((s) => same(s.name, read(row, 'service')) || same(s.name, name));
    const said = read(row, 'category');
    const category = CATEGORY_IDS.find((c: CategoryId) => same(CATEGORIES[c].label, said) || same(c, said)) ?? service?.category ?? 'external';
    const { owner, said: holder } = ownerFrom(read(row, 'owner'));
    const yesNo = (c: 'twoStep' | 'recovery') => read(row, c);
    const renews = read(row, 'renewsOn');
    const renewsOn = dayFrom(renews);
    // A date we can't read is kept in the notes and pointed out, never dropped quietly.
    const lost = renewsOn || /^(|-|n\/?a|none|never)$/i.test(renews) ? null : renews.slice(0, 40);
    if (lost) undated.push(name);
    items.push({
      name, category, owner, serviceId: service?.id ?? null,
      twoStep: YES.test(yesNo('twoStep')) ? 'on' : NO.test(yesNo('twoStep')) ? 'off' : (keyFor(TWO_STEP, yesNo('twoStep')) ?? 'unknown'),
      recovery: YES.test(yesNo('recovery')) ? 'ready' : NO.test(yesNo('recovery')) ? 'not_ready' : (keyFor(RECOVERY, yesNo('recovery')) ?? 'unknown'),
      storage: keyFor(STORAGE, read(row, 'storage')) ?? 'unknown',
      criticality: keyFor(CRITICALITY, read(row, 'criticality')),
      recoveryContact: read(row, 'recoveryContact').slice(0, 120),
      renewsOn,
      notes: [holder && `The file gave the owner as ${holder}.`, lost && `The file gave the renewal date as ${lost}.`, read(row, 'notes')].filter(Boolean).join(' ').slice(0, 600),
    });
  }
  if (!items.length && !already.length) return { ok: false, message: 'We couldn’t find any accounts in that file.' };
  const known = new Set(Object.values(at).filter((n) => n >= 0));
  return { ok: true, items, already, undated, unread: header.filter((h, i) => h && !known.has(i)) };
}
