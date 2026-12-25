import type { AppEnv } from './env.ts';
import { connect, MINUTE } from './lib/http.ts';
import { haveList, refreshList } from './personal/list.ts';
import { addressRounds } from './personal/rounds.ts';
import { doRounds } from './watch/rounds.ts';

/** We ask whether anything's been added to the list of hacked companies four times a day, and more often until we've got it. */
const LIST_EVERY = 360;
const UNTIL_WE_HAVE_IT = 10;

/** Every minute. Each run does one kind of thing, because that's as much as Cloudflare's free plan has room for. */
export async function everyMinute(env: AppEnv, now = Date.now()) {
  const minute = Math.floor(now / MINUTE);
  if (minute % LIST_EVERY === 0 || (minute % UNTIL_WE_HAVE_IT === 0 && !(await haveList(connect(env.DB))))) return void await refreshList(env);
  // Turn about, so that a long line of websites can't keep people waiting, or the other way round.
  const [first, second] = minute % 2 ? [addressRounds, doRounds] : [doRounds, addressRounds];
  if (!(await first(env, now))) await second(env, now);
}
