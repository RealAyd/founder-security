import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, vi } from 'vitest';
import { catchEmail } from './world.ts';

beforeAll(async () => {
  const migrations = (env as unknown as { TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] }).TEST_MIGRATIONS;
  await applyD1Migrations(env.DB, migrations);
  // In development, emails are printed instead of sent. The tests read them from here, the same way a person would read their inbox.
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => catchEmail(args.join(' ')));
});
