import { spawn } from 'node:child_process';

/** Everything that has to pass before a change goes live. They run side by side, and only what fails is shown in full. */
const CHECKS = {
  'Types on the server': ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.worker.json'],
  'Types in the browser': ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.web.json'],
  'Lint rules': ['node_modules/oxlint/bin/oxlint', '--deny-warnings'],
  'Unit and server tests': ['node_modules/vitest/vitest.mjs', 'run'],
};

const run = (args) => new Promise((done) => {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const out of [child.stdout, child.stderr]) out.on('data', (d) => { said += d; });
  child.on('exit', (code) => done({ ok: code === 0, said }));
});

// The types of the database and settings are written first, because the others read them.
const types = await run(['node_modules/cf/bin/cf', 'workers', 'types']);
if (!types.ok) { console.error(types.said); process.exit(1); }

const failed = await Promise.all(Object.entries(CHECKS).map(async ([name, args]) => {
  const { ok, said } = await run(args);
  console.log(`${ok ? 'Passed' : 'FAILED'}  ${name}`);
  return ok ? '' : `\n${name}\n${said}`;
}));
if (failed.some(Boolean)) { console.error(failed.filter(Boolean).join('\n')); process.exit(1); }
