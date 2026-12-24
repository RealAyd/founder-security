import { renderToStaticMarkup } from 'react-dom/server';
export function renderSite({ assets }: { assets: Record<string, { js: string[]; css: string[] }>; origin: string; indexable: boolean }) {
  const page = (path: string, file: string, entry: string) => ({ path, file, html: '<!doctype html>' + renderToStaticMarkup(<html lang="en"><head><title>{path}</title>{assets[entry]!.css.map((h) => <link key={h} rel="stylesheet" href={h} />)}{assets[entry]!.js.map((s) => <script key={s} type="module" src={s} />)}</head><body><h1>{path}</h1><div id="root" /></body></html>) });
  return [page('/', 'index.html', 'site'), page('/pricing', 'pricing.html', 'site'), page('/app-shell', 'app-shell.html', 'app'), page('/404', '404.html', 'site')];
}
