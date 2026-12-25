import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { packPages, pagesFrom } from '../../scripts/pack-pages.ts';

const FILES = {
  'assets/index.html': 'home', 'assets/404.html': 'nothing here', 'assets/pricing.html': '£49', 'assets/guides/keys.html': 'keys', 'assets/robots.txt': 'User-agent: *', 'assets/assets/app-1a2b.js': 'run()',
  'assets/_headers': '/*\n  content-security-policy: default-src \'none\'; img-src \'self\' data:\n  x-frame-options: DENY\n\n/assets/*\n  cache-control: public, max-age=31536000, immutable\n',
  'bundle/index.js': 'export default {};',
  'worker.config.json': JSON.stringify({ name: 'test-copy', assets: { runWorkerFirst: true }, env: { DB: { type: 'd1' }, ASSETS: { type: 'assets' } }, manifest: { type: 'partial', mainModule: 'index.js', modules: {} } }),
};
const folders: string[] = [];
/** A finished build, made up of a few small files. */
function build(files: Record<string, string> = FILES) {
  const folder = mkdtempSync(join(tmpdir(), 'pack-pages-'));
  folders.push(folder);
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(folder, name)), { recursive: true }); writeFileSync(join(folder, name), text); }
  return folder;
}
/** Packs a build, then asks it for pages as the Worker would. */
function packed() {
  const folder = build();
  packPages(folder);
  const list = JSON.parse(/^const ASSETS = pagesFrom\((.*), bytes\);$/m.exec(readFileSync(`${folder}/bundle/with-pages.js`, 'utf8'))![1]!);
  const { fetch } = pagesFrom(list, new Uint8Array(readFileSync(`${folder}/bundle/pages.bin`)).buffer);
  return (path: string, options?: RequestInit) => fetch(new Request(`https://test-copy.example${path}`, options));
}
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true }); });

describe('packing the test copy’s pages inside its Worker', () => {
  it('hands over each page at its usual address, with its type and the site’s security headers', async () => {
    const ask = packed();
    for (const [path, text, type] of [['/', 'home', 'text/html'], ['/pricing', '£49', 'text/html'], ['/guides/keys', 'keys', 'text/html'], ['/404', 'nothing here', 'text/html'], ['/robots.txt', 'User-agent: *', 'text/plain'], ['/assets/app-1a2b.js', 'run()', 'text/javascript']] as const) {
      const res = await ask(path);
      expect([path, res.status, await res.text()]).toEqual([path, 200, text]);
      expect(res.headers.get('content-type')).toBe(`${type}; charset=utf-8`);
      expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; img-src 'self' data:");
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('cache-control')).toBe(path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
    }
  });

  it('sends other ways of writing a page’s address to the usual one', async () => {
    const ask = packed();
    for (const [from, to] of [['/index.html', '/'], ['/pricing/?plan=secure', '/pricing?plan=secure'], ['/pricing.html', '/pricing'], ['/pricing/index', '/pricing'], ['/guides/keys/index.html', '/guides/keys']] as const) {
      const res = await ask(from);
      expect([from, res.status, res.headers.get('location')]).toEqual([from, 307, to]);
    }
  });

  it('has nothing at any other address, and never says to keep that answer', async () => {
    const ask = packed();
    for (const path of ['/nowhere', '/assets/app-old.js', '/_headers', '/robots.txt/', '/assets/app-1a2b.js.html', '/constructor', '/__proto__', '//evil.example', '/%', '/worker.config.json']) {
      const res = await ask(path);
      expect([path, res.status, res.headers.get('cache-control')]).toEqual([path, 404, null]);
    }
  });

  it('doesn’t send a page again to a browser that has it, and only hands pages out', async () => {
    const ask = packed();
    const etag = (await ask('/pricing')).headers.get('etag')!;
    expect(etag).not.toBe((await ask('/')).headers.get('etag'));
    // Cloudflare adds W/ when it squeezes a page on its way out.
    for (const known of [etag, `W/${etag}`]) expect((await ask('/pricing', { headers: { 'if-none-match': known } })).status).toBe(304);
    expect((await ask('/pricing', { headers: { 'if-none-match': '"something-else"' } })).status).toBe(200);
    expect((await ask('/pricing', { method: 'HEAD' })).status).toBe(200);
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await ask('/pricing', { method })).status).toBe(405);
  });

  it('leaves a build that no longer needs Cloudflare’s store', () => {
    const folder = build();
    packPages(folder);
    const settings = JSON.parse(readFileSync(`${folder}/worker.config.json`, 'utf8'));
    expect(settings).toEqual({ name: 'test-copy', env: { DB: { type: 'd1' } }, manifest: { type: 'partial', mainModule: 'with-pages.js', modules: { 'pages.bin': { type: 'data' } } } });
    expect(existsSync(`${folder}/assets`)).toBe(false);
  });

  it('stops at anything it doesn’t understand, instead of guessing', () => {
    expect(() => packPages(build({ ...FILES, 'assets/film.mp4': '' }))).toThrow('film.mp4');
    expect(() => packPages(build({ ...FILES, 'assets/_headers': '/pricing\n  x-frame-options: DENY\n' }))).toThrow('/pricing');
  });
});
