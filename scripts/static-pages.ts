import { runnerImport, type Plugin, type ViteDevServer } from 'vite';
import { settingsFor } from '../settings.ts';

type Assets = { js: string[]; css: string[]; fonts: string[] };
type Rendered = { path: string; file: string; html: string };
type SiteModule = {
  renderSite: (options: { assets: Record<string, Assets>; origin: string; indexable: boolean }) => Rendered[];
};

const RENDERER = '/src/site/render.tsx';

/**
 * Renders the public website to plain HTML files at build time, so visitors and
 * search engines get complete pages without running any JavaScript, and the
 * Worker spends no CPU on them. In development the same pages are rendered on request.
 */
export function staticPages(entries: Record<string, string>): Plugin {
  let mode = 'production';
  const load = async () => (await runnerImport<SiteModule>(RENDERER)).module;

  return {
    name: 'founder-security:static-pages',
    enforce: 'pre',
    configResolved(config) {
      mode = config.mode;
    },

    configureServer(server: ViteDevServer) {
      const assets = Object.fromEntries(
        Object.entries(entries).map(([name, src]) => [name, { js: [`/${src}`], css: [], fonts: [] }]),
      );
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'GET' || !req.headers.accept?.includes('text/html')) return next();
        const path = (req.url ?? '/').split('?')[0]!.replace(/(.)\/$/, '$1');
        try {
          const pages = (await load()).renderSite({ assets, origin: 'http://localhost:5173', indexable: false });
          let page = pages.find((p) => p.path === (path === '/app' || path.startsWith('/app/') ? '/app-shell' : path));
          if (!page) {
            // Vite and the server answer for their own addresses. Anything else gets the same "not found" page as the live site.
            if (/^\/(api|@|src|node_modules)(\/|[a-z-]*)/.test(path) || /\.\w+$/.test(path)) return next();
            page = pages.find((p) => p.path === '/404')!;
            res.statusCode = 404;
          }
          const html = page.file.endsWith('.html');
          res.setHeader('content-type', html ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8');
          res.end(html ? await server.transformIndexHtml(req.url ?? '/', page.html) : page.html);
        } catch (error) {
          next(error);
        }
      });
    },

    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        if (this.environment.name !== 'client') return;
        const assets: Record<string, Assets> = {};
        // The two fonts every page starts with. Asking for them early stops the text jumping when they arrive.
        const fonts = Object.keys(bundle).filter((f) => /(besley|public-sans)-latin-wght-normal-[^/]+\.woff2$/.test(f)).map((f) => `/${f}`);
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || !chunk.isEntry) continue;
          const css = new Set<string>();
          const collect = (file: string, seen = new Set<string>()) => {
            const item = bundle[file];
            if (!item || item.type !== 'chunk' || seen.has(file)) return;
            seen.add(file);
            for (const dep of item.imports) collect(dep, seen);
            for (const sheet of item.viteMetadata?.importedCss ?? []) css.add(`/${sheet}`);
          };
          collect(chunk.fileName);
          assets[chunk.name] = { js: [`/${chunk.fileName}`], css: [...css], fonts };
        }
        const pages = (await load()).renderSite({ assets, origin: process.env.APP_ORIGIN ?? settingsFor(mode).address, indexable: mode === 'production' });
        for (const page of pages) this.emitFile({ type: 'asset', fileName: page.file, source: page.html });
      },
    },
  };
}
