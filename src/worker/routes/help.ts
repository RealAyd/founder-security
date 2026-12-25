import { and, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { FINDING_MOVES, FINDING_STATUS, messageInput, REQUEST_KINDS, requestInput } from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, iso, managers, notFound, only, owners, Problem, requireRecent } from '../lib/http.ts';
import { actorName, addNote, audit, changedSince, commit, mustBelong, notify, room, still } from '../lib/write.ts';
import { placeOrder, tellStaff } from './billing.ts';
import { assignable } from './tasks.ts';

async function request(c: Ctx) {
  const [row] = await c.get('db').select().from(t.requests).where(and(eq(t.requests.id, c.req.param('id') ?? ''), eq(t.requests.businessId, c.get('business').id))).limit(1);
  if (!row) throw notFound('That request');
  return row;
}

export const requests = new Hono<App>().use(managers)
  .post('/', async (c) => {
    const input = await body(c, requestInput);
    await mustBelong(c, { projects: [input.projectId] });
    const id = newId('req');
    const { onlyIf, refusal } = room(c, 'service_requests');
    const res = await commit(c, [c.get('db').insert(t.requests).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'request.create', REQUEST_KINDS[input.kind], { onlyIf })], { id, refusal });
    await tellStaff(c, ['reviewer'], 'A customer has asked for help', 'There is a new request in the queue.', `/app/staff/requests/${id}`);
    return res;
  })
  .post('/:id/messages', async (c) => {
    const row = await request(c);
    if (row.status === 'closed') throw new Problem(409, 'closed', 'This request is closed. Start a new one.');
    const { body: text } = await body(c, messageInput);
    const res = await commit(c, [
      c.get('db').insert(t.messages).values({ id: newId('msg'), businessId: c.get('business').id, requestId: row.id, from: actorName(c), body: text }),
      audit(c, 'request.message', REQUEST_KINDS[row.kind]),
    ]);
    await tellStaff(c, ['reviewer', 'support'], 'A customer replied', 'There is a new message on a request.', `/app/staff/requests/${row.id}`);
    return res;
  })
  /** The customer agrees what will be looked at, what will not, who will do it and what it costs. Nothing starts before this. */
  .post('/:id/authorise', owners, async (c) => {
    requireRecent(c);
    const row = await request(c);
    if (row.status !== 'quoted' || row.quotePence === null) throw new Problem(409, 'not_ready', 'There is no quote waiting for you.');
    const input = await body(c, z.object({ scopeText: z.string().max(6000), quotePence: z.number().int(), permission: z.literal(true, 'Confirm that you are allowed to authorise this work.') }));
    // If we changed the scope or price while this page was open, the customer has to read the new version first.
    if (input.scopeText !== row.scopeText || input.quotePence !== row.quotePence) throw new Problem(409, 'changed', 'The quote has changed since you opened it. Read it again before you approve it.');
    return commit(c, [
      // Looked at again as it's saved, because we could be taking the quote back at this very moment.
      audit(c, 'request.authorise', REQUEST_KINDS[row.kind], { onlyIf: sql`exists (select 1 from service_requests where id = ${row.id} and status = 'quoted' and scope_text = ${row.scopeText} and quote_pence = ${row.quotePence})` }),
      c.get('db').update(t.requests).set({ status: 'authorised', authorisedAt: iso(), authorisedBy: c.get('user').id }).where(eq(t.requests.id, row.id)),
    ], { refusal: changedSince() });
  })
  .post('/:id/pay', owners, async (c) => {
    const row = await request(c);
    if (row.status !== 'authorised' || !row.quotePence || row.paidAt) throw new Problem(409, 'not_ready', 'There is nothing to pay for this request.');
    return c.json(await placeOrder(c, { item: row.kind, pence: row.quotePence, requestId: row.id, back: `/app/help/${row.id}` }));
  })
  .post('/:id/withdraw', async (c) => {
    const row = await request(c);
    if (!['requested', 'scoping', 'quoted'].includes(row.status)) throw new Problem(409, 'too_late', 'Work has been agreed, so send us a message instead.');
    return commit(c, [audit(c, 'request.cancel', REQUEST_KINDS[row.kind], { onlyIf: still(t.requests, row.id, row.status) }), c.get('db').update(t.requests).set({ status: 'closed' }).where(eq(t.requests.id, row.id))], { refusal: changedSince() });
  });

export const findings = new Hono<App>().use(only('owner', 'admin', 'contributor'))
  .post('/:id/move', async (c) => {
    const row = await finding(c);
    const input = await body(c, z.object({ to: z.enum(Object.keys(FINDING_STATUS) as [keyof typeof FINDING_STATUS]), note: z.string().trim().max(1000).default('') }));
    const move = FINDING_MOVES[row.status].find((m) => m.to === input.to && m.by === 'you');
    if (!move) throw new Problem(409, 'wrong_step', 'That isn’t the next step for this finding.');
    if (move.managersOnly && c.get('role') === 'contributor') throw new Problem(403, 'not_allowed', 'An owner or administrator needs to decide this.');
    if (move.needs === 'note' && input.note.length < 10) throw new Problem(422, 'invalid', 'Say why you are accepting this risk, for the record.', { fields: { note: 'Say why you are accepting this risk, for the record.' } });
    const res = await commit(c, [
      // The version they were looking at, so that two people can't move it at once and lose each other's notes.
      audit(c, 'finding.update', `${row.title} (${FINDING_STATUS[input.to]})`, { onlyIf: sql`exists (select 1 from findings where id = ${row.id} and published_at is not null and updated_at = ${row.updatedAt})` }),
      c.get('db').update(t.findings).set({ status: input.to, verification: addNote(c, row.verification, input.note), updatedAt: iso() }).where(eq(t.findings.id, row.id)),
    ], { refusal: changedSince() });
    await tellStaff(c, ['reviewer'], 'A customer has updated something', 'A piece of review work has moved to its next step.', row.requestId ? `/app/staff/requests/${row.requestId}` : '/app/staff');
    return res;
  })
  .post('/:id/assign', managers, async (c) => {
    const row = await finding(c);
    const { assigneeId } = await body(c, z.object({ assigneeId: z.string().max(40).nullable() }));
    await assignable(c, assigneeId);
    const told = assigneeId ? await notify(c, { userId: assigneeId }, { title: 'You have been given a review finding to fix', link: `/app/help/findings/${row.id}` }) : null;
    return commit(c, [c.get('db').update(t.findings).set({ assigneeId, updatedAt: iso() }).where(eq(t.findings.id, row.id)), audit(c, 'finding.update', row.title), ...(told?.statements ?? [])]);
  });

async function finding(c: Ctx) {
  const [row] = await c.get('db').select().from(t.findings).where(and(eq(t.findings.id, c.req.param('id') ?? ''), eq(t.findings.businessId, c.get('business').id))).limit(1);
  if (!row?.publishedAt || (c.get('role') === 'contributor' && row.assigneeId !== c.get('user').id)) throw notFound('That finding');
  return row;
}
