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
  // Named one by one, so that a build nobody has thought about is treated as a real one, and sends its emails instead of printing them.
  const local = mode === 'development' || mode === 'test' || mode === 'browser-tests';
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
          // Make the database first, as the README describes. Without its id a deploy stops, so it can't quietly start again with an empty one.
          id: local ? LOCAL_DATABASE_ID : process.env.D1_DATABASE_ID || undefined,
          // Customer records are kept in the EU. That's fixed when the database is made.
          jurisdiction: 'eu',
        }),
        ASSETS: bindings.assets(),
        APP_ENV: bindings.text(local ? 'development' : 'production'),
        APP_ORIGIN: bindings.text(origin),
        EMAIL_FROM: bindings.text(process.env.EMAIL_FROM ?? ''),
        // Which Claude model the assistant uses. Empty keeps the assistant on its built-in answers.
        ASSISTANT_MODEL: bindings.text(process.env.ASSISTANT_MODEL ?? ''),
        SESSION_SECRET: bindings.secret(),
        ...(local ? localSecrets(mode) : {}),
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
