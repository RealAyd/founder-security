import { and, eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { approvalAnswer, approvalInput, approvalTitle } from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, iso, managers, notFound, Problem, requireRecent } from '../lib/http.ts';
import { actorName, audit, changedSince, commit, mustBelong, room, still, tell } from '../lib/write.ts';

/** One that's still waiting. An answer can't be changed afterwards, and neither can the question. */
async function waiting(c: Ctx) {
  const [row] = await c.get('db').select().from(t.approvals).where(and(eq(t.approvals.id, c.req.param('id') ?? ''), eq(t.approvals.businessId, c.get('business').id))).limit(1);
  if (!row) throw notFound('That request');
  if (row.status !== 'waiting') throw new Problem(409, 'already_done', 'This has already been answered or withdrawn. Reload the page to see how it ended.');
  return row;
}

/**
 * A second person's yes before a change that's hard to undo. We can't stop anybody making the change at the
 * provider, so this is a record of who agreed to what. Only the person who was asked can answer it, and
 * nobody can ask themselves.
 */
export const approvals = new Hono<App>().use(managers)
  .post('/', async (c) => {
    const input = await body(c, approvalInput);
    await mustBelong(c, { assets: [input.assetId] });
    const db = c.get('db');
    const bid = c.get('business').id;
    const [asset] = await db.select({ name: t.assets.name }).from(t.assets).where(and(eq(t.assets.id, input.assetId ?? ''), eq(t.assets.businessId, bid))).limit(1);
    const [approver] = await db.select({ id: t.users.id, name: t.users.name, email: t.users.email }).from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId))
      .where(and(eq(t.memberships.businessId, bid), eq(t.memberships.userId, input.approverId), inArray(t.memberships.role, ['owner', 'admin']))).limit(1);
    if (!approver) throw new Problem(422, 'unknown_reference', 'Choose an owner or administrator of this business.');
    if (approver.id === c.get('user').id) throw new Problem(422, 'invalid', 'Choose somebody other than yourself.', { fields: { approverId: 'Choose somebody other than yourself.' } });
    const id = newId('apr');
    const assetName = asset?.name ?? '';
    const what = approvalTitle({ kind: input.kind, assetName });
    const { onlyIf, refusal } = room(c, 'approvals');
    const told = await tell(c, approver.id, { title: `${actorName(c)} wants your approval`, body: what, link: '/app/approvals' }, {
      subject: 'Someone wants your approval', lines: ['Someone in your team would like you to agree to a change before it’s made.', 'We leave the details out of emails. Sign in to read what it is, then approve it or turn it down.'], button: { label: 'Read it', path: '/app/approvals' },
    });
    const res = await commit(c, [
      db.insert(t.approvals).values({ ...input, id, businessId: bid, assetName, askedById: c.get('user').id, askedBy: actorName(c), approver: approver.name || approver.email }),
      audit(c, 'approval.ask', what, { onlyIf }), ...told.statements,
    ], { id, refusal });
    told.send();
    return res;
  })
  .post('/:id/answer', async (c) => {
    requireRecent(c);
    const row = await waiting(c);
    if (row.approverId !== c.get('user').id) throw new Problem(403, 'not_allowed', 'Only the person who was asked can answer this.');
    const { answer, note } = await body(c, approvalAnswer);
    const what = approvalTitle(row);
    const told = await tell(c, row.askedById, { title: `${actorName(c)} ${answer === 'approved' ? 'approved your request' : 'turned down your request'}`, body: what, link: '/app/approvals' }, {
      subject: 'Your request has been answered', lines: ['Someone has answered a request for approval that you sent.', 'We leave the details out of emails. Sign in to see what they said.'], button: { label: 'See the answer', path: '/app/approvals' },
    });
    const res = await commit(c, [
      audit(c, `approval.${answer}`, what, { onlyIf: still(t.approvals, row.id, 'waiting') }),
      c.get('db').update(t.approvals).set({ status: answer, note, approver: actorName(c), closedAt: iso() }).where(eq(t.approvals.id, row.id)), ...told.statements,
    ], { refusal: changedSince() });
    told.send();
    return res;
  })
  .post('/:id/withdraw', async (c) => {
    const row = await waiting(c);
    if (row.askedById !== c.get('user').id && c.get('role') !== 'owner') throw new Problem(403, 'not_allowed', 'Only the person who asked, or an owner, can withdraw this.');
    return commit(c, [
      audit(c, 'approval.withdrawn', approvalTitle(row), { onlyIf: still(t.approvals, row.id, 'waiting') }),
      c.get('db').update(t.approvals).set({ status: 'withdrawn', closedAt: iso() }).where(eq(t.approvals.id, row.id)),
    ], { refusal: changedSince() });
  });
