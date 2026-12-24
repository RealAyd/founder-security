import { runnerImport, type Plugin, type ViteDevServer } from 'vite';

type Assets = { js: string[]; css: string[] };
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
  const origin = async () => process.env.APP_ORIGIN ?? (await runnerImport<{ brand: { origin: string } }>('/src/shared/brand.ts')).module.brand.origin;

  return {
    name: 'founder-security:static-pages',
    enforce: 'pre',
    configResolved(config) {
      mode = config.mode;
    },

    configureServer(server: ViteDevServer) {
      const assets = Object.fromEntries(
        Object.entries(entries).map(([name, src]) => [name, { js: [`/${src}`], css: [] }]),
      );
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'GET' || !req.headers.accept?.includes('text/html')) return next();
        const path = (req.url ?? '/').split('?')[0]!.replace(/(.)\/$/, '$1');
        try {
          const pages = (await load()).renderSite({ assets, origin: 'http://localhost:5173', indexable: false });
          const page = pages.find((p) => p.path === (path === '/app' || path.startsWith('/app/') ? '/app-shell' : path));
          if (!page) return next();
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end(await server.transformIndexHtml(req.url ?? '/', page.html));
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
          assets[chunk.name] = { js: [`/${chunk.fileName}`], css: [...css] };
        }
        const pages = (await load()).renderSite({ assets, origin: await origin(), indexable: mode === 'production' });
        for (const page of pages) this.emitFile({ type: 'asset', fileName: page.file, source: page.html });
      },
    },
  };
}
