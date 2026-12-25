import { and, asc, desc, eq, getTableColumns, gt, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { dayOf } from '../../shared/dates.ts';
import type { Role, Task, Workspace } from '../../shared/model.ts';
import { deriveTasks, type Derived } from '../../shared/tasks.ts';
import { together } from '../../shared/watch/results.ts';
import * as t from '../db/schema.ts';
import { newId } from './crypto.ts';
import { type Business, DAY, type Db, iso } from './http.ts';
import type { Mail } from './mail.ts';

/** Everything about one business, in one round trip to the database. */
export async function loadWorkspace(db: Db, business: Business, me: { userId: string; role: Role }): Promise<Workspace> {
  const bid = business.id;
  const { writtenBy: _w, publishedBy: _p, createdAt: _c, businessId: _b, ...finding } = getTableColumns(t.findings);
  const { assignedTo: _a, authorisedBy: _u, businessId: _d, ...request } = getTableColumns(t.requests);
  const { businessId: _e, leads: _l, known: _k, dueAt: _t, emailedAt: _m, ...website } = getTableColumns(t.websites);
  const { businessId: _f, ...problem } = getTableColumns(t.siteProblems);

  const [members, invites, projects, people, assets, access, facts, credentials, evidence, backups, contacts, tasks, offboardings, steps, decisions, approvals, findings, requests, messages, websites, problems] = await db.batch([
    db.select({ userId: t.users.id, name: t.users.name, email: t.users.email, role: t.memberships.role, personId: t.memberships.personId, joinedAt: t.memberships.createdAt })
      .from(t.memberships).innerJoin(t.users, eq(t.users.id, t.memberships.userId)).where(eq(t.memberships.businessId, bid)).orderBy(asc(t.memberships.createdAt)),
    db.select({ id: t.invites.id, email: t.invites.email, role: t.invites.role, personId: t.invites.personId, expiresAt: t.invites.expiresAt }).from(t.invites).where(eq(t.invites.businessId, bid)).orderBy(asc(t.invites.createdAt)),
    db.select().from(t.projects).where(eq(t.projects.businessId, bid)).orderBy(asc(t.projects.createdAt)),
    db.select().from(t.people).where(eq(t.people.businessId, bid)).orderBy(asc(t.people.createdAt)),
    db.select().from(t.assets).where(eq(t.assets.businessId, bid)).orderBy(asc(t.assets.createdAt), asc(t.assets.name)),
    db.select().from(t.access).where(eq(t.access.businessId, bid)).orderBy(asc(t.access.createdAt)),
    db.select().from(t.facts).where(eq(t.facts.businessId, bid)),
    db.select().from(t.credentials).where(eq(t.credentials.businessId, bid)).orderBy(asc(t.credentials.createdAt)),
    db.select().from(t.evidence).where(eq(t.evidence.businessId, bid)).orderBy(desc(t.evidence.at)).limit(1000),
    db.select().from(t.backups).where(eq(t.backups.businessId, bid)).orderBy(asc(t.backups.createdAt)),
    db.select().from(t.contacts).where(eq(t.contacts.businessId, bid)).orderBy(asc(t.contacts.createdAt)),
    db.select().from(t.tasks).where(eq(t.tasks.businessId, bid)).orderBy(desc(t.tasks.createdAt)).limit(3000),
    db.select().from(t.offboardings).where(eq(t.offboardings.businessId, bid)).orderBy(desc(t.offboardings.startedAt)),
    db.select().from(t.offboardingSteps).where(eq(t.offboardingSteps.businessId, bid)).orderBy(asc(t.offboardingSteps.position)),
    db.select().from(t.decisions).where(eq(t.decisions.businessId, bid)).orderBy(desc(t.decisions.at)).limit(1000),
    db.select().from(t.approvals).where(eq(t.approvals.businessId, bid)).orderBy(desc(t.approvals.createdAt)),
    db.select(finding).from(t.findings).where(and(eq(t.findings.businessId, bid), isNotNull(t.findings.publishedAt))).orderBy(desc(t.findings.updatedAt)),
    db.select(request).from(t.requests).where(eq(t.requests.businessId, bid)).orderBy(desc(t.requests.createdAt)),
    db.select().from(t.messages).where(eq(t.messages.businessId, bid)).orderBy(asc(t.messages.at)).limit(2000),
    db.select(website).from(t.websites).where(eq(t.websites.businessId, bid)).orderBy(asc(t.websites.createdAt)),
    db.select(problem).from(t.siteProblems).where(and(eq(t.siteProblems.businessId, bid), or(isNull(t.siteProblems.fixedAt), gt(t.siteProblems.fixedAt, iso(Date.now() - 90 * DAY))))).orderBy(asc(t.siteProblems.firstSeenAt)).limit(2000),
  ]);

  const { name, plan, context, assistantServices, createdAt } = business;
  return {
    business: { id: bid, name, plan, context, assistantServices, createdAt },
    me, members, invites, projects, people, assets, access,
    facts: Object.fromEntries(facts.map((f) => [f.questionId, { answer: f.answer, note: f.note, confirmedAt: f.confirmedAt }])),
    credentials, evidence, backups, contacts, tasks,
    offboardings: offboardings.map((o) => ({ ...o, steps: steps.filter((s) => s.offboardingId === o.id) })),
    decisions, approvals, findings,
    requests: requests.map((r) => ({ ...r, messages: messages.filter((m) => m.requestId === r.id) })),
    websites: websites.map((w) => ({ ...w, found: together(...Object.values(w.found)) })),
    problems,
  };
}

/** A contributor sees only what they were given, and just enough about the account to do it. */
export function forContributor(ws: Workspace): Workspace {
  const me = ws.me.userId;
  const tasks = ws.tasks.filter((x) => x.assigneeId === me);
  const findings = ws.findings.filter((f) => f.assigneeId === me);
  const wanted = new Set(tasks.map((x) => x.assetId));
  return {
    business: { ...ws.business, context: { builtBy: 'me', people: [], live: false, payments: false, mobile: false } },
    me: ws.me,
    members: ws.members.filter((m) => m.userId === me),
    invites: [],
    projects: ws.projects.filter((p) => findings.some((f) => f.projectId === p.id)).map((p) => ({ ...p, description: '' })),
    people: [],
    assets: ws.assets.filter((a) => wanted.has(a.id)).map((a) => ({
      id: a.id, serviceId: a.serviceId, name: a.name, category: a.category, projectId: null, owner: 'unknown', ownerPersonId: null, responsiblePersonId: null, recoveryContact: '',
      twoStep: 'unknown', recovery: 'unknown', storage: 'unknown', criticality: a.criticality, renewsOn: null, notes: '', verification: a.verification, reviewedAt: null, hacked: null, createdAt: a.createdAt,
    })),
    access: [], facts: {}, credentials: [],
    evidence: ws.evidence.filter((e) => tasks.some((x) => x.id === e.taskId)),
    backups: [], contacts: [], tasks, offboardings: [], decisions: [], approvals: [], findings, requests: [], websites: [], problems: [],
  };
}

const COMPARED = ['title', 'why', 'area', 'effort', 'priority', 'assetId', 'personId', 'dueOn', 'link'] as const;
const same = (task: Task, d: Derived) => COMPARED.every((k) => task[k] === d[k]) && JSON.stringify(task.steps) === JSON.stringify(d.steps);

export type SyncResult = { created: Task[]; closed: Task[] };

/**
 * Brings the action plan in line with the facts. New problems become tasks,
 * problems that are gone become finished tasks, and everything else is left alone.
 * Changes both the database and the workspace object it was given.
 */
export async function syncTasks(db: Db, ws: Workspace, by: string | null, notes: Record<string, string> = {}, today = dayOf()): Promise<SyncResult> {
  const bid = ws.business.id;
  const now = iso();
  const wanted = new Map(deriveTasks(ws, today).map((d) => [d.key, d]));
  const update: (Derived & { id: string })[] = [];
  const closed: Task[] = [];
  const lapsed: string[] = [];

  for (const task of ws.tasks) {
    if (!task.ruleKey || task.status === 'done') continue;
    const d = wanted.get(task.ruleKey);
    wanted.delete(task.ruleKey);
    if (d) {
      if (!same(task, d)) { update.push({ ...d, id: task.id }); Object.assign(task, { ...d, id: task.id }); }
    } else if (task.status === 'dismissed') {
      // The reason it was set aside no longer applies. Let go of the rule, so it can be raised again if the problem comes back.
      lapsed.push(task.id);
      task.ruleKey = null;
    } else {
      closed.push(task);
      Object.assign(task, { status: 'done', closedAt: now, closedBy: by, closedNote: notes[task.id] ?? '' });
    }
  }

  const created = [...wanted.values()].map(({ key, resolve: _r, ...d }): Task => ({
    ...d, id: newId('tsk'), ruleKey: key, kind: 'rule', status: 'open', assigneeId: null, createdAt: now, closedAt: null, closedBy: null, closedNote: '',
  }));
  ws.tasks = [...created, ...ws.tasks];

  // One statement for each kind of change, however many tasks there are. The values travel as a single JSON parameter.
  const d1 = db.$client;
  const statements = [
    created.length && d1.prepare(`
      insert into tasks (id, business_id, rule_key, kind, title, why, steps, area, effort, priority, asset_id, person_id, due_on, link, created_at)
      select value->>'id', ?1, value->>'ruleKey', 'rule', value->>'title', value->>'why', value->'steps', value->>'area', value->>'effort', value->>'priority',
             value->>'assetId', value->>'personId', value->>'dueOn', value->>'link', ?2
      from json_each(?3) where true on conflict do nothing`).bind(bid, now, JSON.stringify(created)),
    update.length && d1.prepare(`
      update tasks set title = v.value->>'title', why = v.value->>'why', steps = v.value->'steps', area = v.value->>'area', effort = v.value->>'effort',
        priority = v.value->>'priority', asset_id = v.value->>'assetId', person_id = v.value->>'personId', due_on = v.value->>'dueOn', link = v.value->>'link'
      from json_each(?2) as v where tasks.id = v.value->>'id' and tasks.business_id = ?1`).bind(bid, JSON.stringify(update)),
    closed.length && d1.prepare(`
      update tasks set status = 'done', closed_at = ?2, closed_by = ?3, closed_note = v.value->>'note'
      from json_each(?4) as v where tasks.id = v.value->>'id' and tasks.business_id = ?1 and tasks.status in ('open', 'waiting')`)
      .bind(bid, now, by, JSON.stringify(closed.map((x) => ({ id: x.id, note: x.closedNote })))),
    lapsed.length && d1.prepare('update tasks set rule_key = null where business_id = ?1 and id in (select value from json_each(?2))').bind(bid, JSON.stringify(lapsed)),
  ].filter((s) => s !== 0);
  if (statements.length) await d1.batch(statements);
  return { created, closed };
}

/** Tasks that turn up without anybody here changing something: a date has come round, or a company they use has been hacked. */
const BY_ITSELF = /:(renewal|expired|leaving|review|running|restore|hacked)$/;

/**
 * Marks businesses as done for the day before the work starts, and says which ones this call may do. So two people
 * opening one at the same moment don't both do it, and one that always goes wrong can't hold up the ones behind it.
 */
export const claimDay = (db: Db, ids: string[], today = dayOf()) =>
  db.update(t.businesses).set({ syncedOn: today }).where(and(inArray(t.businesses.id, ids), lt(t.businesses.syncedOn, today))).returning({ id: t.businesses.id });

/**
 * Works out what's changed by itself: renewals, end dates, overdue reviews, and news about a company they use.
 * Runs each morning, and whenever someone opens a business that has not been
 * done yet that day. Returns the emails that should go out.
 */
export async function refreshForToday(db: Db, business: Business, ws: Workspace, today = dayOf()): Promise<Mail[]> {
  const { created } = await syncTasks(db, ws, null, {}, today);
  const due = created.filter((x) => BY_ITSELF.test(x.ruleKey ?? ''));
  if (!due.length) return [];

  const recipients = await db.select({ userId: t.users.id, email: t.users.email, reminders: t.memberships.emailReminders }).from(t.memberships)
    .innerJoin(t.users, eq(t.users.id, t.memberships.userId)).where(and(eq(t.memberships.businessId, business.id), sql`${t.memberships.role} in ('owner', 'admin')`));
  const rows = recipients.flatMap((r) => due.slice(0, 20).map((x) => ({
    id: newId('ntf'), businessId: business.id, userId: r.userId, title: x.title, body: x.why, link: x.link ?? '/app/plan', dedupe: `${x.ruleKey}:${today}`,
  })));
  const [first, ...rest] = Array.from({ length: Math.ceil(rows.length / 10) }, (_, i) => db.insert(t.notifications).values(rows.slice(i * 10, i * 10 + 10)).onConflictDoNothing());
  if (first) await db.batch([first, ...rest]);

  return recipients.filter((r) => r.reminders).map((r) => ({
    to: r.email, subject: due.length === 1 ? 'Something in your security plan needs attention' : `${due.length} things in your security plan need attention`,
    lines: ['Something’s come up since you last looked, such as a renewal, a review, someone’s last day, or news about a company you use.', 'We leave the details out of emails. Sign in to see what it is.'],
    button: { label: 'Open your action plan', path: '/app/plan' }, footer: 'You can turn these reminders off in Settings.', key: `due:${business.id}:${r.userId}:${today}`,
  }));
}
