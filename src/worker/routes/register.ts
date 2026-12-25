import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { CATEGORIES } from '../../shared/catalogue/categories.ts';
import { serviceById } from '../../shared/catalogue/services.ts';
import { dayOf } from '../../shared/dates.ts';
import {
  accessInput, assetInput, assetListInput, backupInput, contactInput, CREDENTIAL_STAGES, credentialInput, evidenceInput, personInput, projectInput,
} from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, type Ctx, iso, managers, notFound, Problem } from '../lib/http.ts';
import { actorName, audit, commit, mustBelong, room, type Statement } from '../lib/write.ts';

type Table = typeof t.projects | typeof t.people | typeof t.assets | typeof t.access | typeof t.credentials | typeof t.backups | typeof t.contacts | typeof t.evidence;

/** One row of this business, or "not found". Never a row that belongs to somebody else. */
export async function find<T extends Table>(c: Ctx, table: T, id: string, what: string): Promise<T['$inferSelect']> {
  const [row] = await c.get('db').select().from(table as typeof t.assets).where(and(eq(table.id, id), eq(table.businessId, c.get('business').id))).limit(1);
  if (!row) throw notFound(what);
  return row as T['$inferSelect'];
}
const mine = (c: Ctx, table: Table, id: string) => and(eq(table.id, id), eq(table.businessId, c.get('business').id));

/** A task about something that has been deleted was not completed, so it is removed instead of closed. */
const dropRuleTasks = (c: Ctx, ...patterns: string[]): Statement =>
  c.get('db').delete(t.tasks).where(and(eq(t.tasks.businessId, c.get('business').id), eq(t.tasks.kind, 'rule'), ne(t.tasks.status, 'done'), sql`exists (select 1 from json_each(${JSON.stringify(patterns)}) p where ${t.tasks.ruleKey} like p.value)`));

export const register = new Hono<App>().use(managers)

  /* ---------- Projects ---------- */
  .post('/projects', async (c) => {
    const input = await body(c, projectInput);
    const id = newId('prj');
    const { onlyIf, refusal } = room(c, 'projects');
    return commit(c, [c.get('db').insert(t.projects).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'project.create', input.name, { onlyIf })], { id, refusal });
  })
  .put('/projects/:id', async (c) => {
    const row = await find(c, t.projects, c.req.param('id'), 'That project');
    const input = await body(c, projectInput);
    return commit(c, [c.get('db').update(t.projects).set(input).where(mine(c, t.projects, row.id)), audit(c, 'project.update', input.name)]);
  })
  .delete('/projects/:id', async (c) => {
    const row = await find(c, t.projects, c.req.param('id'), 'That project');
    const db = c.get('db');
    const bid = c.get('business').id;
    return commit(c, [
      db.update(t.assets).set({ projectId: null }).where(and(eq(t.assets.businessId, bid), eq(t.assets.projectId, row.id))),
      db.update(t.requests).set({ projectId: null }).where(and(eq(t.requests.businessId, bid), eq(t.requests.projectId, row.id))),
      db.update(t.findings).set({ projectId: null }).where(and(eq(t.findings.businessId, bid), eq(t.findings.projectId, row.id))),
      db.delete(t.projects).where(mine(c, t.projects, row.id)), audit(c, 'project.delete', row.name),
    ]);
  })

  /* ---------- People ---------- */
  .post('/people', async (c) => {
    const input = await body(c, personInput);
    const id = newId('per');
    const { onlyIf, refusal } = room(c, 'people');
    return commit(c, [c.get('db').insert(t.people).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'person.create', input.name, { onlyIf })], { id, refusal });
  })
  .put('/people/:id', async (c) => {
    const row = await find(c, t.people, c.req.param('id'), 'That person');
    const input = await body(c, personInput);
    return commit(c, [c.get('db').update(t.people).set(input).where(mine(c, t.people, row.id)), audit(c, 'person.update', input.name)]);
  })
  .delete('/people/:id', async (c) => {
    const row = await find(c, t.people, c.req.param('id'), 'That person');
    const db = c.get('db');
    const bid = c.get('business').id;
    const rows = await db.select({ id: t.access.id }).from(t.access).where(and(eq(t.access.businessId, bid), eq(t.access.personId, row.id)));
    return commit(c, [
      dropRuleTasks(c, `person:${row.id}:%`, ...rows.map((a) => `access:${a.id}:%`)),
      // Including the ones an access review made. What has been finished stays, as history.
      db.delete(t.tasks).where(and(eq(t.tasks.businessId, bid), eq(t.tasks.personId, row.id), ne(t.tasks.status, 'done'))),
      db.update(t.tasks).set({ personId: null }).where(and(eq(t.tasks.businessId, bid), eq(t.tasks.personId, row.id))),
      db.delete(t.decisions).where(and(eq(t.decisions.businessId, bid), eq(t.decisions.personId, row.id))),
      db.delete(t.access).where(and(eq(t.access.businessId, bid), eq(t.access.personId, row.id))),
      db.delete(t.offboardings).where(and(eq(t.offboardings.businessId, bid), eq(t.offboardings.personId, row.id))),
      db.update(t.assets).set({ ownerPersonId: null }).where(and(eq(t.assets.businessId, bid), eq(t.assets.ownerPersonId, row.id))),
      db.update(t.assets).set({ responsiblePersonId: null }).where(and(eq(t.assets.businessId, bid), eq(t.assets.responsiblePersonId, row.id))),
      db.update(t.memberships).set({ personId: null }).where(and(eq(t.memberships.businessId, bid), eq(t.memberships.personId, row.id))),
      db.update(t.invites).set({ personId: null }).where(and(eq(t.invites.businessId, bid), eq(t.invites.personId, row.id))),
      db.delete(t.people).where(mine(c, t.people, row.id)), audit(c, 'person.delete', row.name),
    ]);
  })

  /* ---------- Accounts and services ---------- */
  .post('/assets', async (c) => {
    const input = await body(c, assetInput);
    if (input.serviceId && !serviceById(input.serviceId)) input.serviceId = null;
    await mustBelong(c, { projects: [input.projectId], people: [input.ownerPersonId, input.responsiblePersonId] });
    const id = newId('ast');
    const { onlyIf, refusal } = room(c, 'assets');
    return commit(c, [c.get('db').insert(t.assets).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'asset.create', input.name, { onlyIf })], { id, refusal });
  })
  .post('/assets/bulk', async (c) => {
    const { items } = await body(c, assetListInput);
    const bid = c.get('business').id;
    const db = c.get('db');
    const existing = new Set((await db.select({ name: t.assets.name }).from(t.assets).where(eq(t.assets.businessId, bid))).map((a) => a.name.toLowerCase()));
    const rows = items.flatMap((item) => {
      const service = serviceById(item.serviceId);
      const name = item.name ?? service?.name;
      const category = item.category ?? service?.category;
      if (!name || !category || existing.has(name.toLowerCase())) return [];
      existing.add(name.toLowerCase());
      return [{ ...item, serviceId: service?.id ?? null, name, category, criticality: item.criticality ?? (CATEGORIES[category].essential ? 'essential' as const : 'important' as const), id: newId('ast'), businessId: bid }];
    });
    if (!rows.length) throw new Problem(409, 'already_there', 'Those are already in your register.');
    await mustBelong(c, { projects: rows.map((r) => r.projectId), people: rows.flatMap((r) => [r.ownerPersonId, r.responsiblePersonId]) });
    const { onlyIf, refusal } = room(c, 'assets');
    return commit(c, [...rows.map((r) => db.insert(t.assets).values(r)), audit(c, 'asset.bulk', rows.map((r) => r.name).join(', '), { onlyIf })], { refusal });
  })
  .put('/assets/:id', async (c) => {
    const row = await find(c, t.assets, c.req.param('id'), 'That account');
    const input = await body(c, assetInput);
    if (input.serviceId && !serviceById(input.serviceId)) input.serviceId = null;
    await mustBelong(c, { projects: [input.projectId], people: [input.ownerPersonId, input.responsiblePersonId] });
    if (input.owner !== 'other') input.ownerPersonId = null;
    // Evidence supports what was recorded at the time. If the facts change, it has to be confirmed again.
    const changed = (['owner', 'twoStep', 'recovery'] as const).some((k) => row[k] !== input[k] && row[k] !== 'unknown');
    return commit(c, [
      c.get('db').update(t.assets).set({ ...input, ...(changed ? { verification: 'stated' as const } : {}) }).where(mine(c, t.assets, row.id)),
      audit(c, 'asset.update', input.name),
    ]);
  })
  .post('/assets/:id/reviewed', async (c) => {
    const row = await find(c, t.assets, c.req.param('id'), 'That account');
    return commit(c, [c.get('db').update(t.assets).set({ reviewedAt: iso() }).where(mine(c, t.assets, row.id)), audit(c, 'asset.review', row.name)]);
  })
  .delete('/assets/:id', async (c) => {
    const row = await find(c, t.assets, c.req.param('id'), 'That account');
    const db = c.get('db');
    const bid = c.get('business').id;
    const rows = await db.select({ id: t.access.id }).from(t.access).where(and(eq(t.access.businessId, bid), eq(t.access.assetId, row.id)));
    return commit(c, [
      dropRuleTasks(c, `asset:${row.id}:%`, ...rows.map((a) => `access:${a.id}:%`)),
      db.delete(t.access).where(and(eq(t.access.businessId, bid), eq(t.access.assetId, row.id))),
      db.delete(t.evidence).where(and(eq(t.evidence.businessId, bid), eq(t.evidence.assetId, row.id))),
      db.update(t.credentials).set({ assetId: null }).where(and(eq(t.credentials.businessId, bid), eq(t.credentials.assetId, row.id))),
      db.update(t.backups).set({ assetId: null }).where(and(eq(t.backups.businessId, bid), eq(t.backups.assetId, row.id))),
      db.update(t.tasks).set({ assetId: null }).where(and(eq(t.tasks.businessId, bid), eq(t.tasks.assetId, row.id))),
      db.update(t.approvals).set({ assetId: null }).where(and(eq(t.approvals.businessId, bid), eq(t.approvals.assetId, row.id))),
      db.delete(t.assets).where(mine(c, t.assets, row.id)), audit(c, 'asset.delete', row.name),
    ]);
  })

  /* ---------- Who can reach what ---------- */
  .post('/access', async (c) => {
    const input = await body(c, accessInput);
    await mustBelong(c, { people: [input.personId], assets: [input.assetId] });
    const person = await find(c, t.people, input.personId, 'That person');
    const db = c.get('db');
    const [already] = await db.select({ id: t.access.id }).from(t.access).where(and(eq(t.access.businessId, c.get('business').id), eq(t.access.personId, input.personId), eq(t.access.assetId, input.assetId), eq(t.access.status, 'active'))).limit(1);
    if (already) throw new Problem(409, 'already_there', `${person.name} is already recorded for that account. Change the existing entry instead.`);
    const id = newId('acc');
    return commit(c, [db.insert(t.access).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'access.create', person.name)], { id });
  })
  .patch('/access/:id', async (c) => {
    const row = await find(c, t.access, c.req.param('id'), 'That entry');
    const input = await body(c, accessInput.pick({ level: true, endsOn: true }));
    const person = await find(c, t.people, row.personId, 'That person');
    return commit(c, [c.get('db').update(t.access).set(input).where(mine(c, t.access, row.id)), audit(c, 'access.update', person.name)]);
  })
  .post('/access/:id/removed', async (c) => {
    const row = await find(c, t.access, c.req.param('id'), 'That entry');
    const person = await find(c, t.people, row.personId, 'That person');
    return commit(c, [c.get('db').update(t.access).set({ status: 'removed', reviewedAt: iso() }).where(mine(c, t.access, row.id)), audit(c, 'access.remove', person.name)]);
  })

  /* ---------- Credentials: labels and progress, never values ---------- */
  .post('/credentials', async (c) => {
    const input = await body(c, credentialInput);
    await mustBelong(c, { assets: [input.assetId] });
    const id = newId('crd');
    const { onlyIf, refusal } = room(c, 'credentials');
    return commit(c, [c.get('db').insert(t.credentials).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'credential.create', input.label, { onlyIf })], { id, refusal });
  })
  .put('/credentials/:id', async (c) => {
    const row = await find(c, t.credentials, c.req.param('id'), 'That credential');
    const input = await body(c, credentialInput);
    await mustBelong(c, { assets: [input.assetId] });
    return commit(c, [c.get('db').update(t.credentials).set(input).where(mine(c, t.credentials, row.id)), audit(c, 'credential.update', input.label)]);
  })
  .post('/credentials/:id/stage', async (c) => {
    const row = await find(c, t.credentials, c.req.param('id'), 'That credential');
    const input = await body(c, z.object({ stage: z.enum(CREDENTIAL_STAGES), done: z.boolean() }));
    const stages = { ...row.stages };
    if (input.done) stages[input.stage] = iso(); else delete stages[input.stage];
    return commit(c, [c.get('db').update(t.credentials).set({ stages }).where(mine(c, t.credentials, row.id)), audit(c, 'credential.stage', row.label)]);
  })
  .delete('/credentials/:id', async (c) => {
    const row = await find(c, t.credentials, c.req.param('id'), 'That credential');
    return commit(c, [dropRuleTasks(c, `credential:${row.id}`), c.get('db').delete(t.credentials).where(mine(c, t.credentials, row.id)), audit(c, 'credential.delete', row.label)]);
  })

  /* ---------- Evidence: a note or a link ---------- */
  .post('/evidence', async (c) => {
    const input = await body(c, z.intersection(evidenceInput, z.object({ assetId: z.string().max(40) })));
    const row = await find(c, t.assets, input.assetId, 'That account');
    const db = c.get('db');
    return commit(c, [
      db.insert(t.evidence).values({ id: newId('evd'), businessId: c.get('business').id, assetId: row.id, note: input.note, url: input.url, by: actorName(c) }),
      db.update(t.assets).set({ verification: 'evidenced' }).where(and(mine(c, t.assets, row.id), eq(t.assets.verification, 'stated'))),
      audit(c, 'evidence.create', row.name),
    ]);
  })
  .delete('/evidence/:id', async (c) => {
    const row = await find(c, t.evidence, c.req.param('id'), 'That evidence');
    const asset = row.assetId ? await find(c, t.assets, row.assetId, 'That account') : null;
    const db = c.get('db');
    return commit(c, [
      db.delete(t.evidence).where(mine(c, t.evidence, row.id)),
      ...(asset ? [db.update(t.assets).set({ verification: 'stated' }).where(and(mine(c, t.assets, asset.id), inArray(t.assets.verification, ['evidenced', 'confirmed']), sql`not exists (select 1 from evidence e where e.asset_id = ${asset.id})`))] : []),
      audit(c, 'evidence.delete', asset?.name ?? ''),
    ]);
  })

  /* ---------- Backups and emergency contacts ---------- */
  .post('/backups', async (c) => {
    const input = await body(c, backupInput);
    await mustBelong(c, { assets: [input.assetId] });
    notInFuture(input.lastBackupOn, input.lastRestoreOn);
    const id = newId('bkp');
    const { onlyIf, refusal } = room(c, 'backups');
    return commit(c, [c.get('db').insert(t.backups).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'backup.create', input.what, { onlyIf })], { id, refusal });
  })
  .put('/backups/:id', async (c) => {
    const row = await find(c, t.backups, c.req.param('id'), 'That backup');
    const input = await body(c, backupInput);
    await mustBelong(c, { assets: [input.assetId] });
    notInFuture(input.lastBackupOn, input.lastRestoreOn);
    return commit(c, [c.get('db').update(t.backups).set(input).where(mine(c, t.backups, row.id)), audit(c, 'backup.update', input.what)]);
  })
  .delete('/backups/:id', async (c) => {
    const row = await find(c, t.backups, c.req.param('id'), 'That backup');
    return commit(c, [dropRuleTasks(c, `backup:${row.id}:%`), c.get('db').delete(t.backups).where(mine(c, t.backups, row.id)), audit(c, 'backup.delete', row.what)]);
  })
  .post('/contacts', async (c) => {
    const input = await body(c, contactInput);
    const id = newId('con');
    const { onlyIf, refusal } = room(c, 'emergency_contacts');
    return commit(c, [c.get('db').insert(t.contacts).values({ id, businessId: c.get('business').id, ...input }), audit(c, 'contact.create', input.name, { onlyIf })], { id, refusal });
  })
  .put('/contacts/:id', async (c) => {
    const row = await find(c, t.contacts, c.req.param('id'), 'That contact');
    const input = await body(c, contactInput);
    return commit(c, [c.get('db').update(t.contacts).set(input).where(mine(c, t.contacts, row.id)), audit(c, 'contact.update', input.name)]);
  })
  .delete('/contacts/:id', async (c) => {
    const row = await find(c, t.contacts, c.req.param('id'), 'That contact');
    return commit(c, [c.get('db').delete(t.contacts).where(mine(c, t.contacts, row.id)), audit(c, 'contact.delete', row.name)]);
  });

function notInFuture(...days: (string | null)[]) {
  // A day of slack, because the customer's today can be ahead of the server's.
  const limit = dayOf(new Date(Date.now() + 86_400_000));
  if (days.some((d) => d && d > limit)) throw new Problem(422, 'invalid', 'That date is in the future. Enter the day it last happened.');
}
