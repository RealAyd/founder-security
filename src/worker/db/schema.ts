import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { AreaId, Answer, Context, Effort } from '../../shared/assessment/types.ts';
import type { CategoryId } from '../../shared/catalogue/categories.ts';
import type * as M from '../../shared/model.ts';
import type { Hacked, Source } from '../../shared/personal/breaches.ts';
import type { LookResult, Profile } from '../../shared/personal/types.ts';
import type { PlanId } from '../../shared/plans.ts';
import type { RuleId } from '../../shared/watch/rules.ts';
import type { Address, Facts, Found, Leads, Severity, StepId, StepRecord } from '../../shared/watch/types.ts';

/**
 * Every table that belongs to a customer has a business_id, and every query for
 * one goes through it. Passwords, keys and recovery codes have no column anywhere:
 * the closest this gets is "credentials", which holds a label and a to-do list.
 */
const id = () => text().primaryKey();
const business = () => text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' });
const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
const createdAt = () => text('created_at').notNull().default(now);
const flag = (name: string) => integer(name, { mode: 'boolean' }).notNull().default(false);
const list = <T>(name: string) => text(name, { mode: 'json' }).$type<T[]>().notNull().default(sql`'[]'`);
const object = <T>(name: string) => text(name, { mode: 'json' }).$type<T>().notNull().default(sql`'{}'`);

/* ---------- People who sign in ---------- */

export const users = sqliteTable('users', {
  id: id(),
  email: text().notNull().unique(),
  name: text().notNull().default(''),
  passkeyOnly: flag('passkey_only'),
  /** They've asked for an email when something new comes up in their personal check. */
  personalNews: flag('personal_news'),
  createdAt: createdAt(),
  lastSeenAt: text('last_seen_at'),
});

export const loginCodes = sqliteTable('login_codes', {
  /** Hash of a random value held in the browser that asked, so a code only works there. */
  flowHash: text('flow_hash').primaryKey(),
  email: text().notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer().notNull().default(0),
  expiresAt: text('expires_at').notNull(),
}, (t) => [index('login_codes_expires').on(t.expiresAt)]);

export const sessions = sqliteTable('sessions', {
  id: id(),
  tokenHash: text('token_hash').notNull().unique(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  method: text().$type<'code' | 'passkey' | 'recovery'>().notNull(),
  device: text().notNull().default(''),
  createdAt: createdAt(),
  lastSeenAt: text('last_seen_at').notNull(),
  /** When this person last proved who they are. Sensitive actions need this to be recent. */
  verifiedAt: text('verified_at').notNull(),
  expiresAt: text('expires_at').notNull(),
}, (t) => [index('sessions_user').on(t.userId), index('sessions_expires').on(t.expiresAt)]);

export const passkeys = sqliteTable('passkeys', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  publicKey: text('public_key').notNull(),
  counter: integer().notNull().default(0),
  transports: list<string>('transports'),
  name: text().notNull(),
  synced: flag('synced'),
  createdAt: createdAt(),
  lastUsedAt: text('last_used_at'),
}, (t) => [index('passkeys_user').on(t.userId)]);

export const challenges = sqliteTable('webauthn_challenges', {
  flowHash: text('flow_hash').primaryKey(),
  challenge: text().notNull(),
  purpose: text().$type<'sign_in' | 'register' | 'confirm'>().notNull(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: text('expires_at').notNull(),
}, (t) => [index('challenges_expires').on(t.expiresAt)]);

export const recoveryCodes = sqliteTable('recovery_codes', {
  codeHash: text('code_hash').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  usedAt: text('used_at'),
}, (t) => [index('recovery_codes_user').on(t.userId)]);

export const rateLimits = sqliteTable('rate_limits', {
  key: text().primaryKey(),
  hits: integer().notNull(),
  resetsAt: text('resets_at').notNull(),
}, (t) => [index('rate_limits_resets').on(t.resetsAt)]);

/* ---------- Businesses and who belongs to them ---------- */

export const businesses = sqliteTable('businesses', {
  id: id(),
  name: text().notNull(),
  plan: text().$type<PlanId>().notNull().default('free'),
  context: text({ mode: 'json' }).$type<Context>().notNull(),
  /** Off by default: whether the assistant may be told which services are used. */
  assistantServices: flag('assistant_services'),
  /** The last day date-based tasks were worked out, such as renewals and overdue reviews. */
  syncedOn: text('synced_on').notNull().default(''),
  createdAt: createdAt(),
}, (t) => [index('businesses_synced').on(t.syncedOn)]);

export const memberships = sqliteTable('memberships', {
  businessId: business(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: text().$type<M.Role>().notNull(),
  personId: text('person_id'),
  emailReminders: flag('email_reminders'),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.businessId, t.userId] }), index('memberships_user').on(t.userId)]);

export const invites = sqliteTable('invites', {
  id: id(),
  businessId: business(),
  email: text().notNull(),
  role: text().$type<M.Role>().notNull(),
  personId: text('person_id'),
  tokenHash: text('token_hash').notNull().unique(),
  invitedBy: text('invited_by').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('invites_once').on(t.businessId, t.email)]);

/* ---------- What the business owns, and who can reach it ---------- */

export const projects = sqliteTable('projects', {
  id: id(), businessId: business(),
  name: text().notNull(),
  kind: text().$type<keyof typeof M.PROJECT_KINDS>().notNull(),
  url: text().notNull().default(''),
  description: text().notNull().default(''),
  createdAt: createdAt(),
}, (t) => [index('projects_business').on(t.businessId)]);

export const people = sqliteTable('people', {
  id: id(), businessId: business(),
  name: text().notNull(),
  kind: text().$type<keyof typeof M.PERSON_KINDS>().notNull(),
  email: text().notNull().default(''),
  endsOn: text('ends_on'),
  notes: text().notNull().default(''),
  status: text().$type<M.Person['status']>().notNull().default('active'),
  reviewedAt: text('reviewed_at'),
  createdAt: createdAt(),
}, (t) => [index('people_business').on(t.businessId)]);

export const assets = sqliteTable('assets', {
  id: id(), businessId: business(),
  serviceId: text('service_id'),
  name: text().notNull(),
  category: text().$type<CategoryId>().notNull(),
  projectId: text('project_id'),
  owner: text().$type<keyof typeof M.OWNERS>().notNull().default('unknown'),
  ownerPersonId: text('owner_person_id'),
  responsiblePersonId: text('responsible_person_id'),
  recoveryContact: text('recovery_contact').notNull().default(''),
  twoStep: text('two_step').$type<keyof typeof M.TWO_STEP>().notNull().default('unknown'),
  recovery: text().$type<keyof typeof M.RECOVERY>().notNull().default('unknown'),
  storage: text().$type<keyof typeof M.STORAGE>().notNull().default('unknown'),
  criticality: text().$type<keyof typeof M.CRITICALITY>().notNull().default('important'),
  renewsOn: text('renews_on'),
  notes: text().notNull().default(''),
  verification: text().$type<keyof typeof M.VERIFICATION>().notNull().default('stated'),
  reviewedAt: text('reviewed_at'),
  /** The company behind it has turned up on the list of those that have been hacked, and nobody's dealt with it yet. */
  hacked: text({ mode: 'json' }).$type<Hacked>(),
  createdAt: createdAt(),
}, (t) => [index('assets_business').on(t.businessId)]);

export const access = sqliteTable('asset_access', {
  id: id(), businessId: business(),
  personId: text('person_id').notNull(),
  assetId: text('asset_id').notNull(),
  level: text().$type<keyof typeof M.ACCESS_LEVELS>().notNull(),
  endsOn: text('ends_on'),
  status: text().$type<M.Access['status']>().notNull().default('active'),
  reviewedAt: text('reviewed_at'),
  createdAt: createdAt(),
}, (t) => [index('access_business').on(t.businessId), uniqueIndex('access_once').on(t.personId, t.assetId).where(sql`status = 'active'`)]);

export const decisions = sqliteTable('access_decisions', {
  id: id(), businessId: business(),
  personId: text('person_id').notNull(),
  assetId: text('asset_id').notNull(),
  decision: text().$type<M.Decision['decision']>().notNull(),
  note: text().notNull().default(''),
  by: text().notNull(),
  at: text().notNull().default(now),
}, (t) => [index('decisions_business').on(t.businessId, t.at)]);

/** One person asking another to agree to a change before it's made. */
export const approvals = sqliteTable('approvals', {
  id: id(), businessId: business(),
  kind: text().$type<keyof typeof M.APPROVAL_KINDS>().notNull(),
  assetId: text('asset_id'),
  assetName: text('asset_name').notNull().default(''),
  details: text().notNull(),
  status: text().$type<keyof typeof M.APPROVAL_STATUS>().notNull().default('waiting'),
  askedById: text('asked_by_id').notNull(),
  askedBy: text('asked_by').notNull(),
  approverId: text('approver_id').notNull(),
  approver: text().notNull(),
  note: text().notNull().default(''),
  createdAt: createdAt(),
  closedAt: text('closed_at'),
}, (t) => [index('approvals_business').on(t.businessId, t.createdAt)]);

export const evidence = sqliteTable('evidence', {
  id: id(), businessId: business(),
  assetId: text('asset_id'),
  taskId: text('task_id'),
  note: text().notNull().default(''),
  url: text().notNull().default(''),
  by: text().notNull(),
  at: text().notNull().default(now),
}, (t) => [index('evidence_business').on(t.businessId, t.at)]);

export const credentials = sqliteTable('credentials', {
  id: id(), businessId: business(),
  label: text().notNull(),
  kind: text().$type<keyof typeof M.CREDENTIAL_KINDS>().notNull(),
  action: text().$type<keyof typeof M.CREDENTIAL_ACTIONS>().notNull(),
  assetId: text('asset_id'),
  seenIn: list<keyof typeof M.SEEN_IN>('seen_in'),
  duplicate: flag('duplicate'),
  notes: text().notNull().default(''),
  stages: text({ mode: 'json' }).$type<Partial<Record<M.CredentialStage, string>>>().notNull().default(sql`'{}'`),
  createdAt: createdAt(),
}, (t) => [index('credentials_business').on(t.businessId)]);

/* ---------- Answers, plans and recovery ---------- */

export const facts = sqliteTable('facts', {
  businessId: business(),
  questionId: text('question_id').notNull(),
  answer: text().$type<Answer>().notNull(),
  note: text().notNull().default(''),
  confirmedAt: text('confirmed_at').notNull().default(now),
}, (t) => [primaryKey({ columns: [t.businessId, t.questionId] })]);

export const backups = sqliteTable('backups', {
  id: id(), businessId: business(),
  what: text().notNull(),
  assetId: text('asset_id'),
  where: text('kept_at').notNull().default(''),
  lastBackupOn: text('last_backup_on'),
  lastRestoreOn: text('last_restore_on'),
  everyDays: integer('every_days').notNull().default(180),
  notes: text().notNull().default(''),
  createdAt: createdAt(),
}, (t) => [index('backups_business').on(t.businessId)]);

export const contacts = sqliteTable('emergency_contacts', {
  id: id(), businessId: business(),
  name: text().notNull(),
  purpose: text().notNull(),
  reach: text().notNull(),
  createdAt: createdAt(),
}, (t) => [index('contacts_business').on(t.businessId)]);

export const tasks = sqliteTable('tasks', {
  id: id(), businessId: business(),
  /** Set on tasks that come from the rules in src/shared/tasks.ts. */
  ruleKey: text('rule_key'),
  kind: text().$type<M.Task['kind']>().notNull().default('rule'),
  title: text().notNull(),
  why: text().notNull().default(''),
  steps: list<string>('steps'),
  area: text().$type<AreaId>().notNull(),
  effort: text().$type<Effort>(),
  priority: integer().notNull().default(50),
  status: text().$type<M.Task['status']>().notNull().default('open'),
  assetId: text('asset_id'),
  personId: text('person_id'),
  dueOn: text('due_on'),
  link: text(),
  assigneeId: text('assignee_id'),
  createdAt: createdAt(),
  closedAt: text('closed_at'),
  closedBy: text('closed_by'),
  closedNote: text('closed_note').notNull().default(''),
}, (t) => [
  index('tasks_business').on(t.businessId, t.status),
  index('tasks_assignee').on(t.assigneeId),
  // One live task per rule. Finished ones stay as history.
  uniqueIndex('tasks_live_rule').on(t.businessId, t.ruleKey).where(sql`status in ('open', 'waiting', 'dismissed') and rule_key is not null`),
]);

export const offboardings = sqliteTable('offboardings', {
  id: id(), businessId: business(),
  personId: text('person_id').notNull(),
  endsOn: text('ends_on').notNull(),
  status: text().$type<M.Offboarding['status']>().notNull().default('open'),
  startedAt: text('started_at').notNull().default(now),
  completedAt: text('completed_at'),
}, (t) => [index('offboardings_business').on(t.businessId), uniqueIndex('offboardings_open').on(t.personId).where(sql`status = 'open'`)]);

export const offboardingSteps = sqliteTable('offboarding_steps', {
  id: id(), businessId: business(),
  offboardingId: text('offboarding_id').notNull().references(() => offboardings.id, { onDelete: 'cascade' }),
  position: integer().notNull(),
  key: text().notNull(),
  title: text().notNull(),
  detail: text().notNull(),
  assetId: text('asset_id'),
  status: text().$type<M.OffboardingStep['status']>().notNull().default('todo'),
  doneBy: text('done_by'),
  doneAt: text('done_at'),
  note: text().notNull().default(''),
}, (t) => [index('steps_business').on(t.businessId), index('steps_offboarding').on(t.offboardingId, t.position)]);

/* ---------- Professional help ---------- */

export const requests = sqliteTable('service_requests', {
  id: id(), businessId: business(),
  kind: text().$type<keyof typeof M.REQUEST_KINDS>().notNull(),
  projectId: text('project_id'),
  scopes: list<keyof typeof M.SCOPES>('scopes'),
  details: text().notNull(),
  timing: text().notNull().default(''),
  status: text().$type<keyof typeof M.REQUEST_STATUS>().notNull().default('requested'),
  /** The agreed scope, written by us and approved by the customer before any work. */
  scopeText: text('scope_text').notNull().default(''),
  quotePence: integer('quote_pence'),
  /** The named person who will do the work. Shown to the customer with the quote. */
  reviewer: text().notNull().default(''),
  assignedTo: text('assigned_to'),
  authorisedAt: text('authorised_at'),
  authorisedBy: text('authorised_by'),
  paidAt: text('paid_at'),
  createdAt: createdAt(),
}, (t) => [index('requests_business').on(t.businessId), index('requests_status').on(t.status)]);

export const messages = sqliteTable('request_messages', {
  id: id(), businessId: business(),
  requestId: text('request_id').notNull().references(() => requests.id, { onDelete: 'cascade' }),
  from: text('sender').notNull(),
  staff: flag('staff'),
  body: text().notNull(),
  at: text().notNull().default(now),
}, (t) => [index('messages_business').on(t.businessId), index('messages_request').on(t.requestId, t.at)]);

export const findings = sqliteTable('findings', {
  id: id(), businessId: business(),
  requestId: text('request_id'),
  projectId: text('project_id'),
  title: text().notNull(),
  description: text().notNull(),
  service: text().notNull(),
  evidence: text().notNull(),
  impact: text().notNull(),
  recommendation: text().notNull(),
  effort: text().notNull(),
  severity: text().$type<keyof typeof M.SEVERITIES>().notNull(),
  status: text().$type<keyof typeof M.FINDING_STATUS>().notNull().default('confirmed'),
  assigneeId: text('assignee_id'),
  verification: text().notNull().default(''),
  limitations: text().notNull(),
  writtenBy: text('written_by').notNull(),
  /** Customers only see a finding after a second member of staff has checked it. */
  publishedAt: text('published_at'),
  publishedBy: text('published_by'),
  createdAt: createdAt(),
  updatedAt: text('updated_at').notNull().default(now),
}, (t) => [index('findings_business').on(t.businessId), index('findings_request').on(t.requestId)]);

/* ---------- Websites, and what we found on them ---------- */

export const websites = sqliteTable('websites', {
  id: id(), businessId: business(),
  host: text().notNull(),
  domain: text().notNull(),
  borrowed: flag('borrowed'),
  /** What the owner puts on the website to show it's theirs. Everybody can read it there, so it isn't a secret. */
  code: text().notNull(),
  proof: text().$type<'dns' | 'page'>(),
  provedAt: text('proved_at'),
  steps: object<Partial<Record<StepId, StepRecord>>>('steps'),
  /** Kept apart by step, so that looking at one thing again can't wipe out what another found. */
  found: object<Partial<Record<StepId, Found[]>>>('found'),
  addresses: list<Address>('addresses'),
  /** What we saw last time. */
  facts: object<Omit<Facts, 'names'>>('facts'),
  /** What the owner is happy with: who runs their records, where their email and their visitors go, and which addresses there are. */
  known: object<Omit<Facts, 'registrar' | 'expiresOn'>>('known'),
  /**
   * Where the website keeps its data, passed from the step that reads its code to the one that asks the database, then
   * cleared. The key in it is the one the website gives to every visitor. A secret one is never put here.
   */
  leads: text({ mode: 'json' }).$type<Leads>(),
  watch: integer({ mode: 'boolean' }).notNull().default(true),
  /** When the daily look should next visit. */
  dueAt: text('due_at').notNull(),
  /** When we last emailed about it. What's found over the next few hours is in the app, and doesn't need another. */
  emailedAt: text('emailed_at').notNull().default(''),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('websites_once').on(t.businessId, t.host), index('websites_due').on(t.watch, t.dueAt), index('websites_host').on(t.host)]);

/** One line for each thing that's wrong with a website. It stays after it's put right, so people can see what they've done. */
export const siteProblems = sqliteTable('site_problems', {
  id: id(), businessId: business(),
  websiteId: text('website_id').notNull().references(() => websites.id, { onDelete: 'cascade' }),
  rule: text().$type<RuleId>().notNull(),
  key: text().notNull().default(''),
  severity: text().$type<Severity>().notNull(),
  place: text().notNull().default(''),
  more: list<string>('more'),
  firstSeenAt: text('first_seen_at').notNull(),
  lastSeenAt: text('last_seen_at').notNull(),
  fixedAt: text('fixed_at'),
  acceptedAt: text('accepted_at'),
  acceptedBy: text('accepted_by'),
  acceptedNote: text('accepted_note').notNull().default(''),
}, (t) => [uniqueIndex('site_problems_once').on(t.websiteId, t.rule, t.key), index('site_problems_business').on(t.businessId)]);

/* ---------- The personal check ---------- */
/* These belong to one person, not to a business. Nobody they work with can reach them, and nor can our staff. */

/** Only addresses somebody has shown are theirs, with a code we emailed there. */
export const personalEmails = sqliteTable('personal_emails', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  email: text().notNull(),
  checkedAt: text('checked_at'),
  dueAt: text('due_at').notNull(),
  result: text().$type<LookResult>(),
  profile: text({ mode: 'json' }).$type<Profile>(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('personal_emails_once').on(t.userId, t.email), index('personal_emails_due').on(t.dueAt)]);

/** Which hacked companies had an address. What was taken from the company is in `breaches`. We never see what was taken from the person. */
export const personalLeaks = sqliteTable('personal_leaks', {
  id: id(),
  emailId: text('email_id').notNull().references(() => personalEmails.id, { onDelete: 'cascade' }),
  breach: text().notNull(),
  foundAt: text('found_at').notNull(),
  doneAt: text('done_at'),
}, (t) => [uniqueIndex('personal_leaks_once').on(t.emailId, t.breach)]);

/** The steps they've finished. What they found stays with them. */
export const personalSteps = sqliteTable('personal_steps', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  step: text().notNull(),
  doneAt: text('done_at').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.step] })]);

/** The public list of companies that have been hacked. It's the same for everybody, and says nothing about any person. */
export const breaches = sqliteTable('breaches', {
  name: text().primaryKey(),
  title: text().notNull(),
  domain: text().notNull().default(''),
  on: text('happened_on').notNull(),
  added: text('added_at').notNull(),
  people: integer().notNull().default(0),
  kinds: list<string>('kinds'),
  source: text().$type<Source>().notNull(),
  sure: flag('sure'),
  quiet: flag('quiet'),
  /** Whether the accounts people keep with us have been compared with it. */
  compared: flag('compared'),
});

export const orders = sqliteTable('orders', {
  id: id(), businessId: business(),
  item: text().notNull(),
  requestId: text('request_id'),
  pence: integer().notNull(),
  method: text().$type<'card' | 'invoice'>().notNull(),
  status: text().$type<'pending' | 'paid' | 'cancelled' | 'refunded'>().notNull().default('pending'),
  stripeSession: text('stripe_session').unique(),
  orderedBy: text('ordered_by').notNull(),
  createdAt: createdAt(),
  paidAt: text('paid_at'),
}, (t) => [index('orders_business').on(t.businessId), index('orders_status').on(t.status)]);

/* ---------- Keeping people informed, and keeping a record ---------- */

export const notifications = sqliteTable('notifications', {
  id: id(), businessId: business(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  body: text().notNull().default(''),
  link: text().notNull().default(''),
  /** Stops the same reminder being created twice. */
  dedupe: text(),
  createdAt: createdAt(),
  readAt: text('read_at'),
}, (t) => [index('notifications_user').on(t.userId, t.businessId, t.createdAt), uniqueIndex('notifications_once').on(t.userId, t.dedupe)]);

/** A database trigger refuses any change to these rows. They go only when the business is deleted. */
export const auditLog = sqliteTable('audit_log', {
  id: id(),
  businessId: text('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
  actorId: text('actor_id'),
  actor: text().notNull(),
  staff: flag('staff'),
  action: text().notNull(),
  subject: text().notNull().default(''),
  at: text().notNull().default(now),
}, (t) => [index('audit_business').on(t.businessId, t.at), index('audit_at').on(t.at)]);

export const supportGrants = sqliteTable('support_grants', {
  id: id(), businessId: business(),
  grantedBy: text('granted_by').notNull(),
  reason: text().notNull().default(''),
  createdAt: createdAt(),
  expiresAt: text('expires_at').notNull(),
  revokedAt: text('revoked_at'),
}, (t) => [index('grants_business').on(t.businessId)]);

export const assistantUsage = sqliteTable('assistant_usage', {
  businessId: business(),
  day: text().notNull(),
  asked: integer().notNull().default(0),
}, (t) => [primaryKey({ columns: [t.businessId, t.day] })]);

/* ---------- Our own side ---------- */

export const staff = sqliteTable('staff', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  role: text().$type<M.StaffRole>().notNull(),
  createdAt: createdAt(),
});

export const enquiries = sqliteTable('enquiries', {
  id: id(),
  kind: text().$type<M.EnquiryKind>().notNull(),
  name: text().notNull(),
  email: text().notNull(),
  company: text().notNull().default(''),
  message: text().notNull().default(''),
  timing: text().notNull().default(''),
  status: text().$type<'new' | 'replied' | 'closed'>().notNull().default('new'),
  createdAt: createdAt(),
}, (t) => [index('enquiries_status').on(t.status, t.createdAt)]);

export const incidents = sqliteTable('security_incidents', {
  id: id(),
  title: text().notNull(),
  severity: text().$type<keyof typeof M.SEVERITIES>().notNull(),
  status: text().$type<M.IncidentStatus>().notNull().default('open'),
  summary: text().notNull(),
  affected: text().notNull().default(''),
  actions: text().notNull().default(''),
  personalData: flag('personal_data'),
  discoveredAt: text('discovered_at').notNull(),
  reportedAt: text('reported_at'),
  closedAt: text('closed_at'),
  createdBy: text('created_by').notNull(),
  createdAt: createdAt(),
  updatedAt: text('updated_at').notNull().default(now),
});
