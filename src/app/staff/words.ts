import { plural } from '../../shared/dates.ts';
import { FINDING_STATUS, type REQUEST_KINDS, type REQUEST_STATUS } from '../../shared/model.ts';

/** The same steps the customer sees, said from our side of the desk. */
export const REQUEST_STEP: Record<keyof typeof REQUEST_STATUS, string> = {
  requested: 'New', scoping: 'Agreeing the scope', quoted: 'Quote sent', authorised: 'Approved by the customer', active: 'In progress', delivered: 'Delivered', closed: 'Closed',
};
export const FINDING_STEP: Record<keyof typeof FINDING_STATUS, string> = { ...FINDING_STATUS, approved: 'Approved by the customer', accepted: 'Risk accepted by the customer' };

/** One line of the work queue. */
export type Job = {
  id: string; business: string; kind: keyof typeof REQUEST_KINDS; status: keyof typeof REQUEST_STATUS; timing: string; createdAt: string;
  assignedTo: string | null; assignee: string | null; reviewer: string; quotePence: number | null; paidAt: string | null;
  /** Drafts nobody has published, published findings that are waiting for us, and whether the customer had the last word. */
  toCheck: number; toMove: number; waiting: boolean; invoiced: boolean;
};

type Progress = Pick<Job, 'status' | 'quotePence' | 'paidAt' | 'invoiced' | 'toCheck' | 'toMove' | 'waiting'>;

/** What has to happen next, and who has to do it. A question from a customer always comes first. */
export function nextStep(j: Progress): { turn: 'us' | 'them' | 'nobody'; words: string } {
  if (j.status === 'closed') return { turn: 'nobody', words: 'Nothing' };
  if (j.waiting) return { turn: 'us', words: 'Answer their message' };
  if (j.status === 'requested') return { turn: 'us', words: 'Read it and reply' };
  if (j.status === 'scoping') return { turn: 'us', words: 'Write the scope and price' };
  if (j.status === 'quoted') return { turn: 'them', words: 'They read and approve the quote' };
  if (j.status === 'authorised') return j.quotePence && !j.paidAt && !j.invoiced ? { turn: 'them', words: 'They pay' } : { turn: 'us', words: 'Start the work' };
  if (j.toCheck) return { turn: 'us', words: `Check ${plural(j.toCheck, 'draft finding')}` };
  if (j.toMove) return { turn: 'us', words: `Take ${plural(j.toMove, 'finding')} to the next step` };
  return j.status === 'active' ? { turn: 'us', words: 'Carry out the work' } : { turn: 'them', words: 'They read it and make the fixes' };
}
