import { MARK } from '../../src/ui/mark.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OFFERS } from '../../src/shared/plans.ts';
import { PAGES, renderSite } from '../../src/site/render.tsx';

const assets = Object.fromEntries(['site', 'check', 'website', 'personal', 'app'].map((n) => [n, { js: [`/assets/${n}.js`], css: ['/assets/site.css'], fonts: [] }]));
const files = renderSite({ assets, origin: 'https://site.example', indexable: true });
const pages = files.filter((f) => f.file.endsWith('.html'));
const byPath = new Map(pages.map((p) => [p.path, p.html]));
const attributes = (html: string, name: string) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((m) => m[1]!.replaceAll('&amp;', '&').replaceAll('&#x27;', "'"));

/** The app draws these itself, so they are listed here and checked again in the browser tests. */
const APP = [/^\/app$/, /^\/app\/personal$/, /^\/app\/(sign-in|start)(\?plan=(essentials|secure))?$/, /^\/app\/help(\?.*)?$/];

describe('the public website', () => {
  it.each(pages.map((p) => [p.path, p.html] as const))('%s has working links and one clear heading', (path, html) => {
    for (const href of attributes(html, 'href')) {
      if (/^(https:|mailto:)/.test(href)) continue;
      expect(href, `${path} has an insecure link`).not.toMatch(/^http:/);
      const [address, anchor] = href.split('#') as [string, string?];
      const target = address.split('?')[0] || path;
      if (target.startsWith('/app') && target !== '/app-shell' && !target.includes('.')) { expect(APP.some((a) => a.test(address)), `${path} → ${href}`).toBe(true); continue; }
      if (target.startsWith('/assets/')) continue;
      const own = files.some((f) => f.path === target) || existsSync(`public${target}`);
      expect(own, `${path} links to ${href}, which doesn’t exist`).toBe(true);
      // The check opens its own first screen from #start.
      if (anchor && !(target.startsWith('/check') && anchor === 'start')) expect(attributes(byPath.get(target)!, 'id'), `${path} links to ${href}`).toContain(anchor);
    }
    if (path !== '/app-shell') expect(html.match(/<h1[ >]/g), `${path} headings`).toHaveLength(1);
    const ids = attributes(html, 'id');
    expect(new Set(ids).size, `${path} repeats an id`).toBe(ids.length);
  });

  it.each(pages.map((p) => [p.path, p.html] as const))('%s works under the site’s own security rules', (_path, html) => {
    expect(html).not.toMatch(/\sstyle="/);
    expect(html).not.toMatch(/<style[ >]/);
    expect(html).not.toMatch(/\son[a-z]+="/);
    for (const [, tag] of html.matchAll(/<script([^>]*)>/g)) expect(tag).toMatch(/\ssrc="\//);
    for (const src of attributes(html, 'src')) expect(src).toMatch(/^\//);
    expect(html).not.toMatch(/undefined|\[object Object\]|NaN/);
  });

  it('gives every page its own title and description', () => {
    const shown = PAGES.filter((p) => !p.hidden);
    expect(new Set(shown.map((p) => p.title)).size).toBe(shown.length);
    expect(new Set(shown.map((p) => p.description)).size).toBe(shown.length);
    for (const p of shown) expect(p.description.length, p.path).toBeGreaterThan(40);
    for (const p of shown) expect(p.description.length, p.path).toBeLessThan(200);
  });

  it('shows the same prices the payment page charges', () => {
    const pricing = byPath.get('/pricing')!;
    for (const id of ['essentials', 'secure'] as const) expect(pricing).toContain(`£${OFFERS[id].pence / 100}`);
  });

  it('keeps unlisted pages and private areas out of search results', () => {
    const sitemap = files.find((f) => f.path === '/sitemap.xml')!.html;
    expect(sitemap).not.toMatch(/\/app|404/);
    expect(sitemap.match(/<loc>/g)).toHaveLength(PAGES.filter((p) => !p.hidden).length);
    expect(files.find((f) => f.path === '/robots.txt')!.html).toContain('Disallow: /app');
    expect(byPath.get('/app-shell')).toContain('noindex');
  });

  it('never makes a promise the brief rules out', () => {
    for (const p of pages) {
      const words = p.html.replace(/<[^>]+>/g, ' ').toLowerCase();
      expect(words, p.path).not.toMatch(/bank-grade|military-grade|unhackable|100% secure|guarantee(d)? (your )?security|completely secure/);
    }
  });

  it('loads nothing from anyone else', () => {
    // Everything a browser is sent, so that a new folder can't be forgotten. The shared one names other companies on purpose.
    for (const dir of readdirSync('src').filter((d) => d !== 'worker' && d !== 'shared').map((d) => `src/${d}`)) for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (!/\.(tsx?|css)$/.test(f)) continue;
      expect(readFileSync(`${dir}/${f}`, 'utf8'), f).not.toMatch(/fonts\.googleapis|googletagmanager|cdn\.|unpkg|jsdelivr|plausible|posthog|segment\.com|dangerouslySetInnerHTML|innerHTML/);
    }
  });
});

describe('the logo', () => {
  it('is the same helmet in a browser tab as it is on the page', () => {
    const icon = readFileSync('public/favicon.svg', 'utf8');
    for (const shape of Object.values(MARK)) expect(icon).toContain(`d="${shape}"`);
  });
});
