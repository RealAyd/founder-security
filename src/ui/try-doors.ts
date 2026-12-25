import { lanesOf, STEP_IDS, type StepId, toSeeAgain } from '../shared/watch/types.ts';

/** Why something wasn't done. `status` is 500 or more when it went wrong on our side, and 0 when we couldn't be reached. */
type No = { status: number; code: string; message: string };
export type Unfinished<N extends No = No> = { why: N; /** What to try next time. */ left: StepId[] };

/** It says something about one door, and nothing about the others. */
export const onlyThatOne = (why: Pick<No, 'status'>) => why.status >= 500;

/**
 * Tries the doors, side by side where they don't need each other. When one goes wrong on our side, the others carry on.
 * Any other reason would be the same behind every door, so it stops there. Gives back what wasn't finished, if anything.
 */
export async function tryDoors<N extends No>(steps: readonly StepId[], one: (step: StepId) => Promise<void>, asNo: (error: unknown) => N): Promise<Unfinished<N> | null> {
  const left = new Set(steps);
  const wrong = new Set<StepId>();
  const end: { why: N | null } = { why: null };
  const over = () => end.why !== null && !onlyThatOne(end.why);
  await Promise.all(lanesOf(steps).map(async (lane) => {
    for (const step of lane) {
      if (over()) return;
      // It needs what the one before it would have found.
      if (toSeeAgain(step).some((s) => wrong.has(s))) continue;
      try { await one(step); left.delete(step); } catch (error) {
        const no = asNo(error);
        wrong.add(step);
        // A reason that stops everything matters more than one that doesn't.
        if (!end.why || (!over() && !onlyThatOne(no))) end.why = no;
      }
    }
  }));
  const next = [...left].flatMap(toSeeAgain);
  return end.why && { why: end.why, left: STEP_IDS.filter((s) => next.includes(s)) };
}
