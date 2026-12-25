import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { LOCAL_DATABASE_ID } from '../../scripts/local-database-id.ts';
import { pretendOutside } from './outside.mjs';

/**
 * Builds the app the way a release is built, then serves it on this computer with
 * an empty database of its own. The pages, scripts and security headers are the
 * real ones. Emails aren't sent: they go to server.log, where the tests read them.
 * The website check looks at a pretend internet instead of the real one.
 */
const MODE = 'browser-tests';
const FOLDER = `.cloudflare/${MODE}`;
const STATE = `${FOLDER}/state`;
const SECRETS = `.dev.vars.${MODE}`;
const PORT = '4180';
const OUTSIDE = 4182;

const env = { ...process.env, APP_ORIGIN: `http://localhost:${PORT}`, LOCAL_STATE: STATE };
const run = (...args) => spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
const finish = (child) => new Promise((resolve, reject) => {
  let said = '';
  for (const out of [child.stdout, child.stderr]) out.on('data', (d) => { said += d; });
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(said))));
});

/** A test build must never be mistaken for one that's ready to deploy. */
const tidy = () => { rmSync('.cloudflare/output', { recursive: true, force: true }); rmSync(SECRETS, { force: true }); };

rmSync(FOLDER, { recursive: true, force: true });
mkdirSync(FOLDER, { recursive: true });
writeFileSync(SECRETS, `SESSION_SECRET=${randomBytes(32).toString('hex')}\nSTAFF_EMAILS=staff@example.test\nOUTSIDE=http://127.0.0.1:${OUTSIDE}\nHIBP_API_KEY=${'0'.repeat(32)}\n`, { mode: 0o600 });

try {
  await Promise.all([
    finish(run('node_modules/cf/bin/cf', 'd1', 'migrations', 'apply', LOCAL_DATABASE_ID, '--local', '--persist-to', STATE)),
    finish(run('node_modules/vite/bin/vite.js', 'build', '--mode', MODE)),
  ]);
} catch (error) {
  console.error(error.message);
  tidy();
  process.exit(1);
}

const outside = pretendOutside(OUTSIDE);
const server = run('node_modules/vite/bin/vite.js', 'preview', '--port', PORT, '--strictPort');
const log = createWriteStream(`${FOLDER}/server.log`);
server.stdout.pipe(log);
server.stderr.pipe(log);
server.on('exit', (code) => { outside.close(); tidy(); process.exit(code ?? 0); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill());
