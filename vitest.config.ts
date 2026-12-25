import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['test/unit/**/*.test.ts'] } },
      {
        plugins: [
          cloudflareTest(async () => ({
            config: true,
            miniflare: {
              bindings: {
                TEST_MIGRATIONS: await readD1Migrations('./migrations'),
                SESSION_SECRET: 'test-only-session-secret-with-enough-length',
                STAFF_EMAILS: 'staff@example.test',
                HIBP_API_KEY: '0'.repeat(32),
              },
            },
          })),
        ],
        // Each of these takes a second or two at most. Now and then GitHub lends us a very slow computer, and the usual five seconds isn't enough there.
        test: { name: 'api', include: ['test/api/**/*.test.ts'], setupFiles: ['./test/api/setup.ts'], testTimeout: 30_000, hookTimeout: 30_000 },
      },
    ],
  },
});
