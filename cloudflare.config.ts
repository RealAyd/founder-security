import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' };
import { ADDRESS } from './scripts/address.ts';
import { LOCAL_DATABASE_ID } from './scripts/local-database-id.ts';
import { localSecrets } from './scripts/local-secrets.ts';

/**
 * One Worker serves the public site, the customer app and the API.
 *
 * Secrets are never written here. Set them with `cf workers secrets update`
 * (names are listed in .dev.vars.example).
 */
export default defineConfig(({ mode }) => {
  const staging = mode === 'staging';
  const local = mode !== 'production' && !staging;
  const origin = process.env.APP_ORIGIN ?? (local ? 'http://localhost:5173' : ADDRESS);

  return {
    worker: {
      name: staging ? 'founder-security-staging' : 'founder-security',
      compatibilityDate: '2026-12-17',
      compatibilityFlags: ['nodejs_compat'],
      entrypoint,
      assets: {
        htmlHandling: 'auto-trailing-slash',
        notFoundHandling: '404-page',
        runWorkerFirst: ['/api/*', '/app', '/app/*'],
      },
      env: {
        DB: bindings.d1({
          name: staging ? 'founder-security-staging' : 'founder-security',
          // Left unset, the first deploy creates the database. Put its id in D1_DATABASE_ID afterwards.
          id: local ? LOCAL_DATABASE_ID : process.env.D1_DATABASE_ID || undefined,
          // Customer records are stored in the EU. This can only be chosen when the database is created.
          jurisdiction: 'eu',
        }),
        ASSETS: bindings.assets(),
        APP_ENV: bindings.text(local ? 'development' : 'production'),
        APP_ORIGIN: bindings.text(origin),
        EMAIL_FROM: bindings.text(process.env.EMAIL_FROM ?? ''),
        // Which Claude model the assistant uses. Empty keeps the assistant on its built-in answers.
        ASSISTANT_MODEL: bindings.text(process.env.ASSISTANT_MODEL ?? ''),
        SESSION_SECRET: bindings.secret(),
        ...(local ? localSecrets() : {}),
      },
      triggers: [triggers.scheduled({ schedule: '10 6 * * *' })],
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: { enabled: true, invocationLogs: false },
        traces: { enabled: true, headSamplingRate: 0.05 },
        issues: { enabled: true },
      },
    },
  };
});
