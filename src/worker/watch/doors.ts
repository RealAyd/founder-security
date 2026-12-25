import type { Severity, StepResult } from '../../shared/watch/types.ts';
import { each, type Outside, type Reply } from './outside.ts';
import { readPage } from './page.ts';
import { home, isPage, Notes, opened, type Site } from './site.ts';

/** How the start of a real one looks. A website that answers everything with its home page never matches. */
const SETTINGS = /^(?:[^\S\n]*(?:#[^\n]*)?\n){0,40}\s*(?:export\s+)?[A-Z][A-Z0-9_]{2,}\s*=/;
const SQL = /^\s*(?:--|\/\*|SET |CREATE |DROP |INSERT |BEGIN|PRAGMA |USE |COPY |SQLite format 3)/i;
/** Files that aren't text start with a few fixed bytes, so these are read as bytes too. */
const starts = (...bytes: number[]) => ({ test: (text: string) => bytes.every((b, i) => text.charCodeAt(i) === b) });
const ZIP = starts(0x50, 0x4b, 3, 4);
const GZIP = starts(0x1f, 0x8b);
const FOLDER_NOTES = starts(0, 0, 0, 1, 0x42, 0x75, 0x64, 0x31);
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY/;

type File = { path: string; kind: 'settings' | 'code' | 'database' | 'backup' | 'keys' | 'leftover'; looks: Pick<RegExp, 'test'>; severity?: Severity };
const files = (host: string): File[] => {
  const name = host.split('.')[0]!;
  return [
    { path: '/.env', kind: 'settings', looks: SETTINGS },
    { path: '/.env.local', kind: 'settings', looks: SETTINGS },
    { path: '/.env.production', kind: 'settings', looks: SETTINGS },
    { path: '/.git/HEAD', kind: 'code', looks: /^(?:ref: refs\/|[0-9a-f]{40}\s*$)/ },
    { path: '/wp-config.php.bak', kind: 'settings', looks: /DB_PASSWORD/ },
    { path: '/wp-config.php~', kind: 'settings', looks: /DB_PASSWORD/ },
    { path: '/.aws/credentials', kind: 'keys', looks: /aws_access_key_id/i },
    { path: '/serviceAccountKey.json', kind: 'keys', looks: /"private_key"|"type"\s*:\s*"service_account"/ },
    { path: '/id_rsa', kind: 'keys', looks: PRIVATE_KEY },
    { path: '/backup.sql', kind: 'database', looks: SQL },
    { path: '/database.sql', kind: 'database', looks: SQL },
    { path: '/dump.sql', kind: 'database', looks: SQL },
    { path: '/db.sql', kind: 'database', looks: SQL },
    { path: `/${name}.sql`, kind: 'database', looks: SQL },
    { path: '/db.sqlite3', kind: 'database', looks: /^SQLite format 3/ },
    { path: '/backup.zip', kind: 'backup', looks: ZIP },
    { path: `/${name}.zip`, kind: 'backup', looks: ZIP },
    { path: '/backup.tar.gz', kind: 'backup', looks: GZIP },
    { path: '/wp-content/debug.log', kind: 'leftover', looks: /PHP (?:Notice|Warning|Fatal|Deprecated|Parse)/, severity: 'medium' },
    { path: '/docker-compose.yml', kind: 'leftover', looks: /^(?:version|services|name|x-[\w-]+)\s*:/m, severity: 'medium' },
    { path: '/.DS_Store', kind: 'leftover', looks: FOLDER_NOTES, severity: 'low' },
  ];
};

type Tool = { path: string; name: string; looks: RegExp; shows?: true };
const TOOLS: Tool[] = [
  { path: '/adminer.php', name: 'Adminer', looks: /<title>[^<]*Adminer|name=["']auth\[driver\]/i },
  { path: '/phpmyadmin/', name: 'phpMyAdmin', looks: /<title>[^<]*phpMyAdmin|pma_username/i },
  { path: '/phpinfo.php', name: 'Your server’s settings page', looks: /<title>[^<]*phpinfo\(\)|PHP Version \d/i, shows: true },
  { path: '/info.php', name: 'Your server’s settings page', looks: /<title>[^<]*phpinfo\(\)|PHP Version \d/i, shows: true },
  { path: '/server-status', name: 'Your server’s status page', looks: /Apache Server Status/i, shows: true },
];
const FOLDERS = ['/uploads/', '/backup/', '/wp-content/uploads/'];
const DOCS: { path: string; looks: RegExp }[] = [
  { path: '/openapi.json', looks: /"openapi"\s*:\s*"3/ }, { path: '/swagger.json', looks: /"swagger"\s*:\s*"2|"openapi"\s*:/ }, { path: '/docs', looks: /<title>[^<]*(?:Swagger UI|FastAPI|ReDoc)|swagger-ui/i },
];

const answered = (r: Reply) => r.status === 200 || r.status === 206;

/**
 * Tries the handful of addresses where private files are most often left by mistake. It looks at the first
 * few hundred characters to tell a real file from an ordinary page, and keeps nothing of what they say.
 */
export async function doors(out: Outside, site: Site): Promise<StepResult> {
  const n = new Notes('doors');
  const at = await home(out, site.host);
  if (!opened(at, n)) return n.result();
  // Every request stays on this exact address, and nothing is followed anywhere else.
  const open = async (path: string, read = 700) => (await out.ask(`${at.base}${path}`, { read, code: true, patience: 6000 })).reply ?? null;

  let silent = 0;
  const missed = (r: Reply | null) => { if (r) return false; silent += 1; return true; };

  await each(files(site.host), async (f) => {
    const r = await open(f.path);
    if (missed(r)) return;
    n.looked(`open-file:${f.path}`);
    if (answered(r!) && !isPage(r!) && f.looks.test(r!.body)) n.problem('open-file', { key: f.path, place: f.path, more: [f.kind], ...(f.severity ? { severity: f.severity } : {}) });
  });
  await each(TOOLS, async (t) => {
    const r = await open(t.path, 3000);
    if (missed(r)) return;
    n.looked(`open-tool:${t.path}`);
    if (answered(r!) && t.looks.test(r!.body)) n.problem('open-tool', { key: t.path, place: t.path, more: [t.name, t.shows ? 'shows' : 'login'], severity: t.shows ? 'medium' : 'high' });
  });
  await each(FOLDERS, async (path) => {
    const r = await open(path, 1500);
    if (missed(r)) return;
    n.looked(`open-list:${path}`);
    if (answered(r!) && /^(?:index of|directory listing)/i.test(readPage(r!.body).title)) n.problem('open-list', { key: path, place: path, severity: path === '/backup/' ? 'high' : 'medium' });
  });
  await each(DOCS, async (d) => {
    const r = await open(d.path, 3000);
    if (missed(r)) return;
    n.looked(`open-docs:${d.path}`);
    if (answered(r!) && d.looks.test(r!.body)) n.problem('open-docs', { key: d.path, place: d.path });
  });
  const contact = await open('/.well-known/security.txt', 2000);
  if (!missed(contact)) {
    n.looked('no-security-txt');
    if (!(answered(contact!) && !isPage(contact!) && /^contact\s*:/im.test(contact!.body))) n.problem('no-security-txt');
  }
  if (silent) n.missed(`${silent === 1 ? 'One address' : `${silent} addresses`} didn’t answer in time, so we couldn’t tell whether anything was there.`);
  return n.result();
}
