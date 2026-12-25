import { spawnSync } from 'node:child_process';
import { settingsFor } from '../settings.ts';
import { packPages } from './pack-pages.ts';

/**
 * Puts a new version live, in the safest order. Nothing outside this computer
 * changes until every check has passed and the build has worked, and the database
 * is ready before the new code needs it.
 *
 *   npm run deploy               the copy your customers use
 *   npm run deploy -- staging    a private copy, for trying a change first
 *
 * Anything after that goes to `cf deploy`, such as --secrets-file on the first go.
 */
const staging = process.argv[2] === 'staging';
const mode = staging ? 'staging' : 'production';
const extra = process.argv.slice(staging ? 3 : 2);

const CF = [...(process.env.HTTPS_PROXY ? ['--import', './scripts/use-proxy.mjs'] : []), 'node_modules/cf/bin/cf'];
const step = (title, ...args) => {
  console.log(`\n${title}`);
  const { status } = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (status !== 0) { console.error('\nStopped there. The live site hasn’t changed.'); process.exit(status ?? 1); }
};

step('1. Is everything filled in?', 'scripts/launch-check.mjs', mode);
step('2. Do the types, the lint rules and the tests pass?', 'scripts/check.mjs');
step('3. Building', ...CF, 'build', '--mode', mode);
if (staging) packPages('.cloudflare/output/v1/workers/default');
step('4. Bringing the database up to date', ...CF, 'd1', 'migrations', 'apply', settingsFor(mode).databaseId);
step('5. Going live', ...CF, 'deploy', '--prebuilt', '--no-provision', '--mode', mode, ...extra);
