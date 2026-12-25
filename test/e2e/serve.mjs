import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { LOCAL_DATABASE_ID } from '../../scripts/local-database-id.ts';

/**
 * Builds the app the way a release is built, then serves it on this computer with
 * an empty database of its own. The pages, scripts and security headers are the
 * real ones. Emails aren't sent: they go to server.log, where the tests read them.
 */
const MODE = 'browser-tests';
const FOLDER = `.cloudflare/${MODE}`;
const STATE = `${FOLDER}/state`;
const SECRETS = `.dev.vars.${MODE}`;
const PORT = '4180';

const env = { ...process.env, APP_ORIGIN: `http://localhost:${PORT}`, LOCAL_STATE: STATE, EMAIL_FROM: '', ASSISTANT_MODEL: '' };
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
writeFileSync(SECRETS, `SESSION_SECRET=${randomBytes(32).toString('hex')}\nSTAFF_EMAILS=staff@example.test\n`, { mode: 0o600 });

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

const server = run('node_modules/vite/bin/vite.js', 'preview', '--port', PORT, '--strictPort');
const log = createWriteStream(`${FOLDER}/server.log`);
server.stdout.pipe(log);
server.stderr.pipe(log);
server.on('exit', (code) => { tidy(); process.exit(code ?? 0); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill());
