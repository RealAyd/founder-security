import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { staticPages } from './scripts/static-pages.ts';

const entries = {
  site: 'src/site/client.ts',
  check: 'src/check/main.tsx',
  website: 'src/website/main.tsx',
  personal: 'src/personal/main.tsx',
  app: 'src/app/main.tsx',
};

/** Named here so they're prepared before the first request. Discovering them one at a time restarts the server mid-start. */
const serverPackages = [
  '@anthropic-ai/sdk', '@simplewebauthn/server', '@simplewebauthn/server/helpers', 'drizzle-orm', 'drizzle-orm/batch', 'drizzle-orm/d1', 'drizzle-orm/sqlite-core',
  'hono', 'hono/cookie', 'hono/route', 'tldts', 'zod',
];
const browserPackages = [
  'react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'zod', '@cantoo/pdf-lib', '@cantoo/fontkit',
  'react-router', 'react-router/dom', '@tanstack/react-query', '@simplewebauthn/browser',
];

/** The browser tests keep their database apart from the one you develop with. */
const state = process.env.LOCAL_STATE;

export default defineConfig({
  plugins: [staticPages(entries), react(), cloudflare(state ? { persistState: { path: state } } : {})],
  server: { port: 5173, strictPort: true },
  // The biggest file writes PDFs. It's only fetched when somebody makes one.
  build: { target: 'es2023', chunkSizeWarningLimit: 1000 },
  environments: {
    client: { build: { rollupOptions: { input: entries } }, optimizeDeps: { include: browserPackages } },
    ssr: { optimizeDeps: { include: serverPackages } },
  },
});
