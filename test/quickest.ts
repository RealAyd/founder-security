/** How long something takes at its quickest. A busy computer can hold up one go, but not every one of them. */
export async function quickest(work: () => unknown, enough: number): Promise<number> {
  let best = Infinity;
  for (let go = 0; go < 4 && best >= enough; go += 1) {
    const began = Date.now();
    await work();
    best = Math.min(best, Date.now() - began);
  }
  return best;
}
