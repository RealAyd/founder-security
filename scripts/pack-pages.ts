import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';

type Page = { start: number; length: number; type: string; etag: string };
type Pack = { pages: Record<string, Page>; rules: [folder: string, headers: Record<string, string>][] };

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};

/**
 * Puts the test copy's pages inside its Worker, after it's built and before it goes up.
 *
 * Cloudflare has a store for pages, and the live copy uses it. Each file sent there needs a one-time pass,
 * which a Claude Code session in the cloud can't send: its connection puts its own sign-in on every request.
 * On the test copy every page goes through the Worker anyway, because of the front door, so they can travel with it.
 */
export function packPages(build: string) {
  const files = readdirSync(`${build}/assets`, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.slice(`${build}/assets`.length)).filter((f) => f !== '/_headers').toSorted();
  const contents = files.map((file) => readFileSync(`${build}/assets${file}`));

  let start = 0;
  const pages = Object.fromEntries(files.map((file, i): [string, Page] => {
    const type = TYPES[extname(file)];
    if (!type) throw new Error(`Add ${file} to TYPES in scripts/pack-pages.ts, so browsers are told what it is.`);
    const { length } = contents[i]!;
    const page = { start, length, type, etag: `"${createHash('sha256').update(contents[i]!).digest('hex').slice(0, 32)}"` };
    start += length;
    // A page's address has no ".html" on the end, and the home page has no name at all.
    return [file.replace(/(^\/index)?\.html$/, '') || '/', page];
  }));

  const rules = readFileSync(`${build}/assets/_headers`, 'utf8').trim().split(/\n(?=\/)/).map((rule): Pack['rules'][number] => {
    const [path, ...lines] = rule.trim().split('\n');
    if (!path?.endsWith('/*')) throw new Error(`scripts/pack-pages.ts only understands header rules for a whole folder, and “${path}” isn’t one.`);
    return [path.slice(0, -1), Object.fromEntries(lines.map((line) => { const [name, ...value] = line.trim().split(': '); return [name, value.join(': ')]; }))];
  });

  const settings = JSON.parse(readFileSync(`${build}/worker.config.json`, 'utf8'));
  writeFileSync(`${build}/bundle/pages.bin`, Buffer.concat(contents));
  writeFileSync(`${build}/bundle/with-pages.js`, `import app from './${settings.manifest.mainModule}';
import bytes from './pages.bin';
${pagesFrom}
const ASSETS = pagesFrom(${JSON.stringify({ pages, rules })}, bytes);
export default { ...app, fetch: (request, env, context) => app.fetch(request, { ...env, ASSETS }, context) };
`);
  delete settings.assets;
  delete settings.env.ASSETS;
  settings.manifest = { ...settings.manifest, mainModule: 'with-pages.js', modules: { ...settings.manifest.modules, 'pages.bin': { type: 'data' } } };
  writeFileSync(`${build}/worker.config.json`, JSON.stringify(settings, null, 2));
  rmSync(`${build}/assets`, { recursive: true });
}

/** Answers for the pages as Cloudflare's store would. It's copied into the Worker as it stands, so it can't use anything outside itself. */
export function pagesFrom({ pages, rules }: Pack, bytes: ArrayBuffer) {
  return {
    async fetch(input: Request | URL): Promise<Response> {
      const request = new Request(input);
      const { pathname, search } = new URL(request.url);
      const headers = new Headers({ 'cache-control': 'public, max-age=0, must-revalidate' });
      for (const [folder, all] of rules) if (pathname.startsWith(folder)) for (const [name, value] of Object.entries(all)) headers.set(name, value);
      const page = pages[pathname];
      if (!page) {
        // /pricing/, /pricing.html and /pricing/index are all the page at /pricing.
        const address = pathname.replace(/(\/index)?(\.html|\/)?$/, '') || '/';
        if (!pages[address]?.type.startsWith('text/html')) return new Response(null, { status: 404 });
        headers.set('location', address + search);
        return new Response(null, { status: 307, headers });
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers });
      headers.set('etag', page.etag);
      if (request.headers.get('if-none-match')?.includes(page.etag)) return new Response(null, { status: 304, headers });
      headers.set('content-type', page.type);
      return new Response(new Uint8Array(bytes, page.start, page.length), { headers });
    },
  };
}
