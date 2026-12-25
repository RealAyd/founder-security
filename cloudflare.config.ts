import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' };
import { LOCAL_DATABASE_ID } from './scripts/local-database-id.ts';
import { localSecrets } from './scripts/local-secrets.ts';
import { settingsFor } from './settings.ts';

/**
 * One Worker serves the public site, the customer app and the API. What changes
 * from one copy to another is in settings.ts.
 *
 * Secrets are never written here. Set them with `cf workers secrets update`
 * (names are listed in .dev.vars.example).
 */
export default defineConfig(({ mode }) => {
  const staging = mode === 'staging';
  // Named one by one, so that a build nobody has thought about is treated as a real one, and sends its emails instead of printing them.
  const local = mode === 'development' || mode === 'test' || mode === 'browser-tests';
  const { address, databaseId, emailFrom, assistantModel, watchLooks } = settingsFor(mode ?? 'production');
  const host = local || !address ? '' : new URL(address).hostname;

  return {
    worker: {
      // The test copy keeps the name it was made with. Another name would be another copy, with an address and an empty database of its own.
      name: staging ? 'founder-security-staging' : 'silverknight',
      compatibilityDate: '2026-12-17',
      // The second one sends the website check in by a website's front door, like any visitor, even for one kept in the same Cloudflare account.
      compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
      entrypoint,
      // Your own domain is connected when you deploy, and the workers.dev address is then switched off, so there's only one way in.
      ...(host.endsWith('.workers.dev') ? { workersDev: true } : host ? { domains: [host], workersDev: false } : {}),
      // Without this, each version of the test copy would get an address of its own as well.
      previewUrls: false,
      assets: {
        htmlHandling: 'auto-trailing-slash',
        // An address without a page goes to the Worker, which shows "not found". Cloudflare would let browsers keep that answer for as long as a real file.
        notFoundHandling: 'none',
        // Everything on the test copy goes past its front door first. See src/worker/lib/door.ts.
        runWorkerFirst: staging || ['/api/*', '/app', '/app/*'],
      },
      env: {
        DB: bindings.d1({
          name: staging ? 'founder-security-staging' : 'silverknight',
          // Make the database first, as the README describes. Without its id a deploy stops, so it can't quietly start again with an empty one.
          id: local ? LOCAL_DATABASE_ID : databaseId || undefined,
          // Customer records are kept in the EU. That's fixed when the database is made.
          jurisdiction: 'eu',
        }),
        ASSETS: bindings.assets(),
        APP_ENV: bindings.text(local ? 'development' : staging ? 'staging' : 'production'),
        APP_ORIGIN: bindings.text(local ? process.env.APP_ORIGIN ?? 'http://localhost:5173' : address),
        EMAIL_FROM: bindings.text(emailFrom),
        ASSISTANT_MODEL: bindings.text(assistantModel),
        WATCH_LOOKS: bindings.text(String(watchLooks)),
        SESSION_SECRET: bindings.secret(),
        // Naming it here means the test copy can't be deployed without one.
        ...(staging ? { TEST_COPY_CODE: bindings.secret() } : {}),
        ...(local ? localSecrets(mode) : {}),
      },
      triggers: [
        // Every hour from 6:10 to 10:10 (UTC): dates, reminders and tidying up. Each run picks up where the last one stopped.
        triggers.scheduled({ schedule: '10 6-10 * * *' }),
        // Every minute: one look at one website, or at a few email addresses. Most runs find nothing due and stop at once.
        triggers.scheduled({ schedule: '* * * * *' }),
      ],
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: { enabled: true, invocationLogs: false },
        // Off on purpose. A trace keeps the whole address of everything we ask for, and looking somebody up puts their email address in it.
        traces: { enabled: false },
        issues: { enabled: true },
      },
    },
  };
});
