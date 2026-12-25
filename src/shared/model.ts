import { z } from 'zod';
import { CATEGORY_IDS } from './catalogue/categories.ts';
import type { Answer, AreaId, Context, Effort } from './assessment/types.ts';
import { LEVELS } from './levels.ts';
import type { Hacked } from './personal/breaches.ts';
import type { PlanId } from './plans.ts';
import type { SiteProblem, Website } from './watch/types.ts';

/* ---------- Labels: the one place each stored value gets its wording ---------- */

// Our pages forbid turning text into code. Without this, zod tries to on every visit and the browser reports it.
z.config({ jitless: true });

export const ROLES = {
  owner: { label: 'Owner', can: 'Everything, including billing, support access and closing the account' },
  admin: { label: 'Administrator', can: 'Change everything except billing, support access and closing the account' },
  viewer: { label: 'Viewer', can: 'See everything, change nothing' },
  contributor: { label: 'Contributor', can: 'See and complete only the tasks and findings given to them' },
} as const;
export type Role = keyof typeof ROLES;

export const OWNERS = { business: 'The business', founder: 'A founder personally', other: 'Someone else', unknown: 'Not sure' } as const;
export const TWO_STEP = { on: 'Enabled', off: 'Disabled', unknown: 'Unknown', not_offered: 'Not offered' } as const;
export const RECOVERY = { ready: 'Ready', not_ready: 'Not set up', unknown: 'Unknown' } as const;
export const STORAGE = {
  vault: 'In a password manager',
  elsewhere: 'Somewhere else, such as notes, a browser or messages',
  unknown: 'Not sure',
  not_needed: 'No password (I sign in another way)',
} as const;
export const CRITICALITY = { essential: 'Essential: the business stops without it', important: 'Important', useful: 'Useful' } as const;
export const VERIFICATION = {
  stated: 'Stated by you',
  evidenced: 'Evidence recorded',
  confirmed: 'Confirmed by a team member',
  checked: 'Checked by our reviewer',
} as const;

export const PERSON_KINDS = {
  founder: 'Founder',
  cofounder: 'Co-founder',
  developer: 'Developer',
  agency: 'Agency',
  employee: 'Employee',
  adviser: 'Adviser',
} as const;
export type PersonKind = keyof typeof PERSON_KINDS;
/** Deciding that somebody's access should end isn't the same as ending it, so the words say which this is. */
export const DECISIONS = { keep: 'Kept as it was', reduce: 'To be reduced', remove: 'To be removed' } as const;
export const ACCESS_LEVELS = { owner: 'Owner', admin: 'Administrator', member: 'Limited access' } as const;

export const PROJECT_KINDS = {
  website: 'Website',
  saas: 'Online service (SaaS)',
  shop: 'Online shop',
  mobile: 'Mobile app',
  internal: 'Internal tool',
  api: 'Backend or API',
  other: 'Something else',
} as const;

export const CREDENTIAL_KINDS = {
  password: 'Password',
  api_key: 'API key or token',
  database: 'Database address or password',
  signing_key: 'App signing key or certificate',
  server_key: 'Server access key',
  recovery_codes: 'Recovery codes',
  other: 'Something else',
} as const;
export const CREDENTIAL_ACTIONS = {
  transfer: { label: 'Transfer securely', meaning: 'Move it into your password manager or secret manager' },
  confirm: { label: 'Confirm ownership', meaning: 'Find out whose account it belongs to before you touch it' },
  replace: { label: 'Replace credential', meaning: 'It has been seen in places it should not be, so create a new one' },
  revoke: { label: 'Revoke obsolete access', meaning: 'Nothing uses it any more, so cancel it at the provider' },
  review: { label: 'Review manually', meaning: 'Changing it could break something, so look at it with whoever runs it' },
  leave: { label: 'Leave unchanged', meaning: 'It is already stored and used correctly' },
} as const;
export const SEEN_IN = {
  chat: 'Messages or email',
  notes: 'Notes, documents or spreadsheets',
  ai: 'An AI chat or coding tool',
  code: 'Source code',
  browser: 'A browser’s saved passwords',
  person: 'Someone who has since left',
} as const;

const TASK_STATUS = {
  open: 'To do',
  waiting: 'Waiting for confirmation',
  done: 'Done',
  dismissed: 'Not needed',
} as const;

export const STEP_STATUS = {
  todo: 'To do',
  awaiting: 'Awaiting your confirmation',
  confirmed: 'Completed',
  not_needed: 'Not needed',
} as const;

/** How serious a problem, a finding or an incident is. The same four words as everywhere else. */
export const SEVERITIES = LEVELS;
export const FINDING_STATUS = {
  confirmed: 'Finding confirmed',
  proposed: 'Correction proposed',
  approved: 'Approved by you',
  testing: 'In a test environment',
  verified_test: 'Verified in testing',
  released: 'Released',
  verified: 'Verified after release',
  accepted: 'Risk accepted by you',
} as const;
export const FINDING_FLOW = ['confirmed', 'proposed', 'approved', 'testing', 'verified_test', 'released', 'verified'] as const;
export const FINDING_STEPS: Record<(typeof FINDING_FLOW)[number], [title: string, text: string]> = {
  confirmed: ['Finding confirmed', 'We show you the evidence and what it means for your customers.'],
  proposed: ['Correction proposed', 'We explain what should change and roughly how much work it is.'],
  approved: ['You approve it', 'Nothing changes until you say so.'],
  testing: ['Tried in a test environment', 'The change is made somewhere that isn’t your live application.'],
  verified_test: ['Checked', 'We test that the problem has gone and that everything else still works.'],
  released: ['Released', 'You put the change live when you’re ready.'],
  verified: ['Checked again', 'We repeat the test on the live application.'],
};

/** Changes worth a second opinion, because they're hard to undo or can lock the business out. */
export const APPROVAL_KINDS = {
  domain: 'Transferring a domain',
  ownership: 'Changing who owns the business or an account',
  admin: 'Giving or removing administrator access',
  recovery: 'Changing how you get back into an account',
  credentials: 'Moving or replacing passwords and keys',
  service: 'Switching off an important service',
  payments: 'Changing payment or payout settings',
  other: 'Something else',
} as const;
export const APPROVAL_STATUS = { waiting: 'Waiting for an answer', approved: 'Approved', declined: 'Turned down', withdrawn: 'Withdrawn' } as const;

export const REQUEST_KINDS = {
  review: 'Application security review',
  setup: 'Guided security setup',
  vault: 'Help moving credentials into a password manager',
  handover: 'Developer handover or departure',
  other: 'Something else',
} as const;
export const REQUEST_STATUS = {
  requested: 'Received',
  scoping: 'Agreeing the scope',
  quoted: 'Quote ready for you',
  authorised: 'Approved by you',
  active: 'In progress',
  delivered: 'Delivered',
  closed: 'Closed',
} as const;

export const SCOPES = {
  signin: 'Sign-in and passwords',
  permissions: 'Who can see and do what',
  database: 'Database',
  data: 'Customer data',
  admin: 'Administration area',
  secrets: 'Keys and secrets',
  dependencies: 'Third-party code',
  payments: 'Payments',
  hosting: 'Cloud hosting',
  backups: 'Backups',
  mobile: 'Mobile app',
  encryption: 'Encryption',
} as const;
/** What each part of a review looks at, in the words the website and the request form both use. */
export const SCOPE_COVERS: Record<keyof typeof SCOPES, string> = {
  signin: 'How people prove who they are, and what happens when they forget',
  permissions: 'Whether each person can reach only what they should',
  database: 'How it’s set up, and who and what may read or change it',
  data: 'What you hold about people, where it goes and how it’s protected',
  admin: 'Who has the most powerful access, and whether they still need it',
  secrets: 'Where keys are kept, and whether any are exposed',
  dependencies: 'Known problems in the code you didn’t write',
  payments: 'Whether orders and refunds can be tampered with',
  hosting: 'Settings that leave something open that should be shut',
  backups: 'Whether you could really get your data back',
  mobile: 'What the app stores on the phone and how it talks to your server',
  encryption: 'Whether information is protected with current, supported methods',
};

/* ---------- The record of changes ---------- */

export const AUDIT = {
  'business.create': 'set up the business', 'business.update': 'changed the business details', 'business.export': 'downloaded a copy of all data',
  'project.create': 'added the project', 'project.update': 'changed the project', 'project.delete': 'removed the project',
  'person.create': 'added', 'person.update': 'changed the details of', 'person.delete': 'removed the record of',
  'asset.create': 'added the account', 'asset.bulk': 'added several accounts', 'asset.update': 'changed the account', 'asset.delete': 'removed the account', 'asset.review': 'reviewed the account', 'asset.ask': 'asked someone to confirm who owns', 'asset.confirm': 'confirmed who owns',
  'access.create': 'recorded access for', 'access.update': 'changed the access of', 'access.remove': 'recorded that access was removed for', 'access.review': 'reviewed the access of',
  'credential.create': 'added the credential', 'credential.update': 'changed the credential', 'credential.stage': 'updated progress on', 'credential.delete': 'removed the credential',
  'evidence.create': 'recorded evidence for', 'evidence.delete': 'removed evidence from',
  'fact.update': 'updated the answer to', 'fact.import': 'added answers from a free check',
  'backup.create': 'added the backup', 'backup.update': 'updated the backup', 'backup.delete': 'removed the backup',
  'contact.create': 'added the emergency contact', 'contact.update': 'changed the emergency contact', 'contact.delete': 'removed the emergency contact',
  'task.create': 'added a task:', 'task.update': 'changed a task:', 'task.done': 'completed a task:', 'task.submit': 'said this is done and asked for confirmation:', 'task.dismiss': 'marked as not needed:', 'task.reopen': 'reopened a task:', 'task.assign': 'gave someone a task:', 'task.delete': 'removed a task:',
  'approval.ask': 'asked for approval:', 'approval.approved': 'approved:', 'approval.declined': 'turned down:', 'approval.withdrawn': 'withdrew a request for approval:',
  'offboarding.start': 'started offboarding', 'offboarding.step': 'updated the offboarding step', 'offboarding.complete': 'finished offboarding', 'offboarding.cancel': 'cancelled offboarding',
  'me.name': 'changed their name to', 'me.email': 'changed their email address from', 'me.passkey_add': 'added a passkey', 'me.passkey_remove': 'removed a passkey', 'me.passkey_only': 'set their account to passkeys only', 'me.codes_on': 'allowed emailed codes to sign them in again', 'me.recovery_new': 'made new recovery codes', 'me.recovery_used': 'signed in with a recovery code',
  'member.invite': 'invited', 'member.uninvite': 'cancelled the invitation for', 'member.join': 'joined as', 'member.role': 'changed the role of', 'member.remove': 'removed', 'member.leave': 'left the business',
  'request.create': 'asked for help with', 'request.message': 'sent a message about', 'request.authorise': 'approved the scope and price for', 'request.update': 'updated the request for', 'request.cancel': 'withdrew the request for',
  'website.add': 'added the website', 'website.prove': 'showed that this website is theirs:', 'website.check': 'checked the website', 'website.watch': 'switched on the daily look at', 'website.unwatch': 'switched off the daily look at', 'website.delete': 'removed the website',
  'website.worse': 'saw something new on', 'website.better': 'saw something put right on', 'website.stopped': 'couldn’t find the code any more on',
  'problem.accept': 'set aside:', 'problem.known': 'said this was them:', 'problem.reopen': 'brought back:',
  'finding.publish': 'published a finding:', 'finding.update': 'updated a finding:', 'finding.withdraw': 'withdrew a finding:',
  'finding.draft': 'wrote a draft finding:', 'finding.edit': 'changed a draft finding:', 'finding.delete': 'deleted a draft finding:',
  'order.create': 'ordered', 'order.paid': 'recorded the payment for', 'order.cancel': 'cancelled the order for', 'order.refund': 'recorded a refund for', 'order.keep': 'deleted their business, and we have to keep this order:',
  'support.grant': 'allowed our support team to look, until', 'support.revoke': 'ended support access', 'support.view': 'looked at your workspace with your permission',
  'assistant.settings': 'changed what the assistant can see',
  'staff.add': 'gave staff access to', 'staff.role': 'changed the staff role of', 'staff.remove': 'removed staff access from', 'staff.customer': 'opened the customer record for', 'incident.create': 'recorded an incident:', 'incident.update': 'updated an incident:', 'enquiry.update': 'marked an enquiry as', 'enquiry.delete': 'deleted an enquiry',
} as const;
export type AuditAction = keyof typeof AUDIT;
/** People can call themselves anything, so their email address goes with their name. Customers never get one that belongs to our staff. */
export type AuditEntry = { id: string; actor: string; email: string | null; staff: boolean; action: AuditAction; subject: string; at: string };

/* ---------- Our own staff ---------- */

export const STAFF_ROLES = {
  admin: { label: 'Administrator', can: 'Manage staff, incidents and everything below' },
  reviewer: { label: 'Reviewer', can: 'Agree scopes, carry out reviews and write findings' },
  support: { label: 'Support', can: 'Answer enquiries, billing questions and messages' },
} as const;
export type StaffRole = keyof typeof STAFF_ROLES;
export const ENQUIRY_KINDS = { consultation: 'Consultation', agency: 'Agency', waitlist: 'Waiting list', question: 'Question' } as const;
export type EnquiryKind = keyof typeof ENQUIRY_KINDS;
export const INCIDENT_STATUS = { open: 'Investigating', contained: 'Contained', resolved: 'Resolved' } as const;
export type IncidentStatus = keyof typeof INCIDENT_STATUS;

/**
 * How a finding moves from found to fixed, and who may move it.
 * "us" is our reviewer. "you" is the customer, or the developer they gave it to.
 */
export type FindingMove = { to: keyof typeof FINDING_STATUS; by: 'us' | 'you'; label: string; needs?: 'verification' | 'note'; managersOnly?: boolean };
export const FINDING_MOVES: Record<keyof typeof FINDING_STATUS, FindingMove[]> = {
  confirmed: [
    { to: 'proposed', by: 'us', label: 'Propose the correction' },
    { to: 'accepted', by: 'you', label: 'Accept the risk instead', needs: 'note', managersOnly: true },
  ],
  proposed: [
    { to: 'approved', by: 'you', label: 'Approve the correction', managersOnly: true },
    { to: 'accepted', by: 'you', label: 'Accept the risk instead', needs: 'note', managersOnly: true },
  ],
  approved: [{ to: 'testing', by: 'you', label: 'The fix is in our test environment' }],
  testing: [
    { to: 'verified_test', by: 'us', label: 'Verified in testing', needs: 'verification' },
    { to: 'approved', by: 'us', label: 'Not fixed yet, send back', needs: 'verification' },
  ],
  verified_test: [{ to: 'released', by: 'you', label: 'We have released the fix', managersOnly: true }],
  released: [
    { to: 'verified', by: 'us', label: 'Verified after release', needs: 'verification' },
    { to: 'approved', by: 'us', label: 'Still present, send back', needs: 'verification' },
  ],
  verified: [],
  accepted: [{ to: 'confirmed', by: 'you', label: 'Reopen this finding', managersOnly: true }],
};

/** Who has to do something next. Nobody, once it is fixed and checked or the risk has been accepted. */
export const findingTurn = (status: keyof typeof FINDING_STATUS): 'us' | 'you' | null =>
  FINDING_MOVES[status].some((m) => m.by === 'us') ? 'us' : status === 'accepted' || !FINDING_MOVES[status].length ? null : 'you';

/** How a request moves on our side. Work can only start from "authorised", which only the customer can set. */
export const REQUEST_MOVES: Record<keyof typeof REQUEST_STATUS, (keyof typeof REQUEST_STATUS)[]> = {
  requested: ['scoping', 'closed'],
  scoping: ['quoted', 'closed'],
  quoted: ['scoping', 'closed'],
  authorised: ['active', 'closed'],
  active: ['delivered', 'closed'],
  delivered: ['active', 'closed'],
  closed: [],
};
/** What can happen to this one next. If we're holding money for work that isn't finished, it goes back before the work is called off. */
export const requestMoves = (r: { status: keyof typeof REQUEST_STATUS; quotePence: number | null; paidAt: string | null }) =>
  REQUEST_MOVES[r.status].filter((to) => to !== 'closed' || r.status === 'delivered' || !r.quotePence || !r.paidAt);

const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const oneOf = <T extends Record<string, unknown>>(o: T) => z.enum(keys(o));

/* ---------- What people can send us. The app and the server use the same rules. ---------- */

const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`);
const name = (what: string, max = 80) => text(max).min(1, `Enter ${what}.`);
/** Turned into a date and back, because 30 February is read as 2 March. */
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date.').refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Enter a real date.');
const id = z.string().regex(/^[a-z]{2,4}_[0-9a-z]{20}$/);
const link = text(500).refine((u) => u === '' || /^https:\/\/[^\s@]+$/.test(u), 'Enter a web address that starts with https://');
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter an email address, like you@example.com.'));

const contextInput = z.object({
  builtBy: z.enum(['me', 'developer', 'cofounder', 'not_built']),
  people: z.array(z.enum(['cofounder', 'developer', 'employees'])).max(3),
  live: z.boolean(),
  payments: z.boolean(),
  mobile: z.boolean(),
}) satisfies z.ZodType<Context>;

/** An invitation says who sent it and for which business, so neither name can carry a link, or characters that hide or reorder the words around it. */
const shownToStrangers = (what: string) => name(what).refine((s) => !/:\/\/|\bwww\.|[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]/iu.test(s), 'Leave out web addresses and hidden characters.');
/** What somebody calls themselves. Their team sees it next to what they do. */
export const personName = shownToStrangers('your name');
export const businessInput = z.object({ name: shownToStrangers('your business name'), context: contextInput });

export const projectInput = z.object({
  name: name('a project name'),
  kind: oneOf(PROJECT_KINDS),
  url: link.default(''),
  description: text(600).default(''),
});

export const personInput = z.object({
  name: name('their name'),
  kind: oneOf(PERSON_KINDS),
  email: z.union([z.literal(''), email]).default(''),
  endsOn: day.nullable().default(null),
  notes: text(600).default(''),
});

export const assetInput = z.object({
  serviceId: z.string().max(40).nullable().default(null),
  name: name('a name for this account'),
  category: z.enum(CATEGORY_IDS),
  projectId: id.nullable().default(null),
  owner: oneOf(OWNERS).default('unknown'),
  ownerPersonId: id.nullable().default(null),
  responsiblePersonId: id.nullable().default(null),
  recoveryContact: text(120).default(''),
  twoStep: oneOf(TWO_STEP).default('unknown'),
  recovery: oneOf(RECOVERY).default('unknown'),
  storage: oneOf(STORAGE).default('unknown'),
  criticality: oneOf(CRITICALITY).default('important'),
  renewsOn: day.nullable().default(null),
  notes: text(600).default(''),
});

/** Adding several at once, from a list of services or a spreadsheet. Anything left out is filled in from the service. */
export const assetListInput = z.object({
  items: z.array(assetInput.omit({ name: true, category: true, criticality: true }).extend({
    name: name('a name for this account').optional(), category: z.enum(CATEGORY_IDS).optional(), criticality: oneOf(CRITICALITY).optional(),
  })).min(1, 'Choose at least one service.').max(60, 'Add up to 60 at a time.'),
});

export const accessInput = z.object({
  personId: id,
  assetId: id,
  level: oneOf(ACCESS_LEVELS),
  endsOn: day.nullable().default(null),
});

export const credentialInput = z.object({
  label: name('a label'),
  kind: oneOf(CREDENTIAL_KINDS),
  action: oneOf(CREDENTIAL_ACTIONS),
  assetId: id.nullable().default(null),
  seenIn: z.array(oneOf(SEEN_IN)).max(6).default([]),
  duplicate: z.boolean().default(false),
  notes: text(400).default(''),
});
export const CREDENTIAL_STAGES = ['stored', 'replaced', 'revoked', 'verified', 'cleaned'] as const;
export type CredentialStage = (typeof CREDENTIAL_STAGES)[number];

/** What shows that something has been done. Optional when a task is finished. */
export const proofInput = z.object({ note: text(600).default(''), url: link.default('') });
export const evidenceInput = proofInput.refine((e) => e.note || e.url, { message: 'Add a note or a link.', path: ['note'] });

export const approvalInput = z.object({
  kind: z.enum(keys(APPROVAL_KINDS), 'Choose what kind of change it is.'),
  assetId: id.nullable().default(null),
  details: name('what will change', 1500),
  approverId: z.string('Choose who to ask.').min(1, 'Choose who to ask.').max(40),
});
/** Whoever asked needs to know what to change, so a "no" always says why. */
export const approvalAnswer = z.object({ answer: z.enum(['approved', 'declined']), note: text(600).default('') })
  .refine((a) => a.answer === 'approved' || a.note, { message: 'Say why, so they know what to change.', path: ['note'] });

export const backupInput = z.object({
  what: name('what is backed up'),
  assetId: id.nullable().default(null),
  where: text(160).default(''),
  lastBackupOn: day.nullable().default(null),
  lastRestoreOn: day.nullable().default(null),
  everyDays: z.number().int().min(7).max(365).default(180),
  notes: text(400).default(''),
});

export const contactInput = z.object({
  name: name('a name'),
  purpose: name('when to call them', 160),
  reach: name('a phone number or email', 160),
});

export const taskInput = z.object({
  title: name('what needs doing', 140),
  detail: text(800).default(''),
  area: z.enum(['ownership', 'credentials', 'authentication', 'developer', 'application', 'continuity']),
  dueOn: day.nullable().default(null),
  assigneeId: id.nullable().default(null),
});

export const factInput = z.object({ answer: z.enum(['yes', 'no', 'unsure']), note: text(400).default('') });

export const requestInput = z.object({
  kind: oneOf(REQUEST_KINDS),
  projectId: id.nullable().default(null),
  scopes: z.array(oneOf(SCOPES)).max(12).default([]),
  details: name('a few words about what you need', 2000),
  timing: text(160).default(''),
}).refine((r) => r.kind !== 'review' || r.scopes.length > 0, { path: ['scopes'], message: 'Choose at least one thing for us to look at.' });

export const messageInput = z.object({ body: name('a message', 2000) });

export const inviteInput = z.object({ email, role: z.enum(['admin', 'viewer', 'contributor']), personId: id.nullable().default(null) });

export const enquiryInput = z.object({
  kind: oneOf(ENQUIRY_KINDS),
  name: name('your name'),
  email,
  company: text(120).default(''),
  message: text(2000).default(''),
  timing: text(160).default(''),
  /** Left empty by people. Filled in by simple bots. */
  website: z.string().max(200).default(''),
});

/* ---------- What staff can send ---------- */

export const findingInput = z.object({
  title: name('a title', 160),
  projectId: id.nullable().default(null),
  service: name('what it affects', 160),
  description: name('what is wrong', 4000),
  evidence: name('the evidence', 4000),
  impact: name('what it could mean for the business', 2000),
  recommendation: name('what to do about it', 4000),
  effort: name('how much work it is', 160),
  severity: oneOf(SEVERITIES),
  verification: text(2000).default(''),
  limitations: name('what was not covered', 2000),
});

export const requestUpdate = z.object({
  scopeText: text(6000),
  quotePence: z.number().int().min(0).max(10_000_000).nullable(),
  reviewer: text(120),
  assignedTo: z.string().max(40).nullable(),
});

export const incidentInput = z.object({
  title: name('a title', 160),
  severity: oneOf(SEVERITIES),
  status: oneOf(INCIDENT_STATUS).default('open'),
  summary: name('what happened', 4000),
  affected: text(2000).default(''),
  actions: text(4000).default(''),
  personalData: z.boolean().default(false),
  discoveredAt: z.iso.datetime({ message: 'Enter when it was discovered.' }),
  reportedAt: z.iso.datetime().nullable().default(null),
});

/* ---------- What the app receives ---------- */

export type Project = z.output<typeof projectInput> & { id: string };
export type Person = z.output<typeof personInput> & { id: string; status: 'active' | 'leaving' | 'left'; reviewedAt: string | null };
export type Asset = z.output<typeof assetInput> & {
  id: string; verification: keyof typeof VERIFICATION; reviewedAt: string | null; createdAt: string;
  /** The company behind it was hacked, and nobody here has dealt with it yet. We fill this in, not the customer. */
  hacked: Hacked | null;
};
export type Access = z.output<typeof accessInput> & { id: string; status: 'active' | 'removed'; reviewedAt: string | null };
export type Credential = z.output<typeof credentialInput> & { id: string; stages: Partial<Record<CredentialStage, string>>; createdAt: string };
export type Backup = z.output<typeof backupInput> & { id: string };
export type Contact = z.output<typeof contactInput> & { id: string };
export type Fact = { answer: Answer; note: string; confirmedAt: string };
export type Evidence = { id: string; assetId: string | null; taskId: string | null; note: string; url: string; by: string; at: string };

export type Task = {
  id: string;
  ruleKey: string | null;
  kind: 'rule' | 'manual' | 'confirm_owner';
  title: string;
  why: string;
  steps: string[];
  area: AreaId;
  effort: Effort | null;
  priority: number;
  status: keyof typeof TASK_STATUS;
  assetId: string | null;
  personId: string | null;
  dueOn: string | null;
  link: string | null;
  assigneeId: string | null;
  createdAt: string;
  closedAt: string | null;
  closedBy: string | null;
  closedNote: string;
};

export type OffboardingStep = {
  id: string;
  key: string;
  title: string;
  detail: string;
  assetId: string | null;
  status: keyof typeof STEP_STATUS;
  doneBy: string | null;
  doneAt: string | null;
  note: string;
};
export type Offboarding = { id: string; personId: string; endsOn: string; status: 'open' | 'complete'; startedAt: string; completedAt: string | null; steps: OffboardingStep[] };

export type Decision = { id: string; personId: string; assetId: string; decision: keyof typeof DECISIONS; note: string; by: string; at: string };

export type Approval = Omit<z.output<typeof approvalInput>, 'approverId'> & {
  id: string;
  status: keyof typeof APPROVAL_STATUS;
  /** Names are kept as well as ids. People leave and accounts are closed, often because of what was agreed here, and it still has to make sense. */
  assetName: string;
  askedById: string;
  askedBy: string;
  approverId: string;
  approver: string;
  note: string;
  createdAt: string;
  /** When it was answered or withdrawn. */
  closedAt: string | null;
};

/** What was asked for, in one line. */
export const approvalTitle = (a: Pick<Approval, 'kind' | 'assetName'>) => APPROVAL_KINDS[a.kind] + (a.assetName ? ` (${a.assetName})` : '');

export type Finding = {
  id: string;
  requestId: string | null;
  projectId: string | null;
  title: string;
  description: string;
  service: string;
  evidence: string;
  impact: string;
  recommendation: string;
  effort: string;
  severity: keyof typeof SEVERITIES;
  status: keyof typeof FINDING_STATUS;
  assigneeId: string | null;
  verification: string;
  limitations: string;
  publishedAt: string | null;
  updatedAt: string;
};

export type Message = { id: string; from: string; staff: boolean; body: string; at: string };
export type ServiceRequest = {
  id: string;
  kind: keyof typeof REQUEST_KINDS;
  projectId: string | null;
  scopes: (keyof typeof SCOPES)[];
  details: string;
  timing: string;
  status: keyof typeof REQUEST_STATUS;
  scopeText: string;
  reviewer: string;
  quotePence: number | null;
  authorisedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  messages: Message[];
};

export type Member = { userId: string; name: string; email: string; role: Role; personId: string | null; joinedAt: string };
export type Invite = { id: string; email: string; role: Role; personId: string | null; expiresAt: string };

export type Workspace = {
  business: { id: string; name: string; plan: PlanId; context: Context; assistantServices: boolean; createdAt: string };
  me: { userId: string; role: Role };
  members: Member[];
  invites: Invite[];
  projects: Project[];
  people: Person[];
  assets: Asset[];
  access: Access[];
  facts: Record<string, Fact>;
  credentials: Credential[];
  evidence: Evidence[];
  backups: Backup[];
  contacts: Contact[];
  tasks: Task[];
  offboardings: Offboarding[];
  decisions: Decision[];
  approvals: Approval[];
  findings: Finding[];
  requests: ServiceRequest[];
  websites: Website[];
  /** What's wrong with the websites, and what was put right in the last 90 days. */
  problems: SiteProblem[];
};
