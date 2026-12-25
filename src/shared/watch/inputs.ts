import { z } from 'zod';
import { readAddress } from './address.ts';
import { type Problem, STEP_IDS, type StepId } from './types.ts';

export const websiteAddress = z.string().max(500, 'That’s too long to be a web address.').transform((typed, c) => {
  const read = readAddress(typed);
  if ('host' in read) return read.host;
  c.addIssue({ code: 'custom', message: read.problem });
  return z.NEVER;
});

/** A random word kept in the visitor's own browser. Their code is worked out from it, so only they can use that code. */
export const VISITOR = /^[0-9a-v]{24}$/;
export const newVisitor = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => (b % 32).toString(32)).join('');

/** Adding a website inside the app. Somebody who already put their code up for a free check brings the word it came from, and doesn't have to do it again. */
export const websiteInput = z.object({ address: websiteAddress, visitor: z.string().regex(VISITOR, 'Reload the page and try again.').optional() });
export const lookInput = z.object({ step: z.enum(STEP_IDS as [StepId, ...StepId[]]) });
export const watchInput = z.object({ watch: z.boolean() });
/**
 * A number that stands for what's on the screen, so that somebody deciding about a problem that's changed since is asked
 * to look again. We don't send the words, because files are often named after a long random code, just as keys are.
 */
export const seenAs = (p: Pick<Problem, 'severity' | 'place'>): number => {
  let n = 0x811c9dc5;
  for (const c of `${p.severity} ${p.place}`) n = Math.imul(n ^ c.codePointAt(0)!, 0x01000193);
  return n >>> 0;
};
export const leaveInput = z.object({ note: z.string().trim().max(400).default(''), seen: z.number().int().min(0).max(0xffffffff) });

export const websiteProofInput = z.object({ address: websiteAddress, visitor: z.string().regex(VISITOR, 'Reload the page and try again.') });
export const websiteStepInput = websiteProofInput.extend({
  step: z.enum(STEP_IDS as [StepId, ...StepId[]]),
  /** What an earlier step learned about where the data is kept, signed by us. */
  sealed: z.string().max(20_000).optional(),
});
