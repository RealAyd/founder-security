import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { staticPages } from './scripts/static-pages.ts';

const entries = {
  site: 'src/site/client.ts',
  check: 'src/check/main.tsx',
  app: 'src/app/main.tsx',
};

export default defineConfig({
  plugins: [staticPages(entries), react(), cloudflare()],
  server: { port: 5173, strictPort: true },
  build: { target: 'es2023' },
  environments: {
    client: { build: { rollupOptions: { input: entries } } },
  },
});
