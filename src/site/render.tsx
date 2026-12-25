import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { brand } from '../shared/brand.ts';
import { PAGE_HEADERS } from '../shared/headers.ts';
import { home } from './home.tsx';
import { Frame, type Page } from './layout.tsx';
import { learn } from './learn.tsx';
import { personalCheck } from './personal.tsx';
import { services } from './services.tsx';
import { trust } from './trust.tsx';
import { websitePages } from './website.tsx';

type Assets = { js: string[]; css: string[]; fonts?: string[] };
type Options = { assets: Record<string, Assets>; origin: string; indexable: boolean };

export const PAGES: Page[] = [home, ...websitePages, personalCheck, ...services, ...trust, ...learn];

const appShell: Page = {
  path: '/app-shell', title: 'Your account', description: 'Sign in to your account.', entry: 'app', hidden: true, bare: true,
  body: (
    <>
      <div id="root"><p className="loading">Opening your account…</p></div>
      <noscript><p className="loading">The app needs JavaScript. The <a href="/guides">guides</a> work without it.</p></noscript>
    </>
  ),
};

function Document({ page, assets, origin, indexable, children }: Options & { page: Page; children: ReactNode }) {
  const own = assets[page.entry ?? 'site']!;
  const title = page.path === '/' ? page.title : `${page.title} | ${brand.name}`;
  const url = `${origin}${page.path === '/' ? '/' : page.path}`;
  return (
    <html lang="en-GB">
      <head>
        <meta charSet="utf-8" />
        <title>{title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content={page.description} />
        {page.hidden || !indexable ? <meta name="robots" content="noindex" /> : <link rel="canonical" href={url} />}
        {!page.hidden && (
          <>
            <meta property="og:type" content={page.path.startsWith('/guides/') ? 'article' : 'website'} />
            <meta property="og:site_name" content={brand.name} />
            <meta property="og:title" content={page.title} />
            <meta property="og:description" content={page.description} />
            <meta property="og:url" content={url} />
            <meta property="og:image" content={`${origin}/social.png`} />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta property="og:image:alt" content={`${brand.name}: a key rack with some of its keys missing`} />
            <meta name="twitter:card" content="summary_large_image" />
          </>
        )}
        <meta name="theme-color" content="#0f2c4a" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        {(own.fonts ?? []).map((f) => <link key={f} rel="preload" href={f} as="font" type="font/woff2" crossOrigin="" />)}
        {own.css.map((f) => <link key={f} rel="stylesheet" href={f} />)}
        {own.js.map((f) => <script key={f} type="module" src={f} />)}
      </head>
      <body>{children}</body>
    </html>
  );
}

const fileFor = (path: string) => (path === '/' ? 'index.html' : `${path.slice(1)}.html`);
const text = (path: string, body: string) => ({ path, file: path.slice(1), html: body });

/** The addresses that search engines should know about. */
const sitemap = (origin: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.filter((p) => !p.hidden).map((p) => `  <url><loc>${origin}${p.path}</loc></url>`).join('\n')}\n</urlset>\n`;

const manifest = { name: brand.name, short_name: brand.name, start_url: '/app', scope: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#0f2c4a', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] };

/** How to report a weakness, in the place researchers look for it. It has to carry an end date, so it is renewed by every release. */
const securityText = (origin: string) => `Contact: ${brand.email.security ? `mailto:${brand.email.security}` : `${origin}/contact?about=question`}\nExpires: ${new Date(Date.now() + 330 * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z\nPreferred-Languages: en\nCanonical: ${origin}/.well-known/security.txt\nPolicy: ${origin}/security\n`;

/** Every page carries the same protections. Files with a fingerprint in their name never change, so browsers may keep them. */
const headersFile = () => `/*\n${Object.entries(PAGE_HEADERS).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n\n/assets/*\n  cache-control: public, max-age=31536000, immutable\n`;

export function renderSite(options: Options): { path: string; file: string; html: string }[] {
  const { origin, indexable } = options;
  return [
    ...[...PAGES, appShell].map((page) => ({
      path: page.path, file: fileFor(page.path),
      html: `<!doctype html>${renderToStaticMarkup(<Document {...options} page={page}>{page.bare ? page.body : <Frame path={page.path}>{page.body}</Frame>}</Document>)}`,
    })),
    text('/sitemap.xml', sitemap(origin)),
    text('/robots.txt', indexable ? `User-agent: *\nDisallow: /app\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n'),
    text('/manifest.webmanifest', `${JSON.stringify(manifest, null, 2)}\n`),
    text('/.well-known/security.txt', securityText(origin)),
    text('/_headers', headersFile()),
  ];
}
