import { spawnSync } from 'node:child_process';
import { LOCAL_DATABASE_ID } from './local-database-id.ts';

/** Applies any new migrations to the local database. Never touches a deployed one. */
const { status } = spawnSync(process.execPath, ['node_modules/cf/bin/cf', 'd1', 'migrations', 'apply', LOCAL_DATABASE_ID, '--local'], { stdio: ['ignore', 'ignore', 'inherit'] });
process.exit(status ?? 1);
