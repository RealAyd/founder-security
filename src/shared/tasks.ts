import { gapFor, gapStatement } from './assessment/engine.ts';
import { QUESTIONS, question, type QuestionId } from './assessment/questions.ts';
import { AREA_IDS, type Answer, type AreaId, type Effort, type Status } from './assessment/types.ts';
import type { CategoryId } from './catalogue/categories.ts';
import { serviceById } from './catalogue/services.ts';
import { addDays, daysBetween, formatDay, listOf, plural } from './dates.ts';
import { HIGH, type Level, LEVELS, levelOf } from './levels.ts';
import { passwordsTaken, taken, when } from './personal/breaches.ts';
import { wordsFor } from './watch/rules.ts';
import { needsDoing } from './watch/types.ts';
import {
  CREDENTIAL_ACTIONS, OWNERS, type Access, type Asset, type Backup, type Credential, type CredentialStage, type Person, type Task, type Workspace,
} from './model.ts';

/** What "mark as done" changes. Tasks follow the facts, so completing one updates the record behind it. */
export type Resolve =
  | { set: 'asset'; id: string; patch: Partial<Pick<Asset, 'owner' | 'ownerPersonId' | 'twoStep' | 'recovery' | 'storage' | 'hacked'>> }
  | { set: 'fact'; id: QuestionId; answer: Answer }
  | { set: 'access'; id: string }
  | { set: 'person_review'; id: string }
  | { set: 'backup'; id: string; field: 'lastBackupOn' | 'lastRestoreOn' };

export type Derived = {
  key: string;
  title: string;
  why: string;
  steps: string[];
  area: AreaId;
  effort: Effort | null;
  priority: number;
  assetId: string | null;
  personId: string | null;
  dueOn: string | null;
  link: string | null;
  resolve: Resolve | null;
};

export const REVIEW_EVERY_DAYS = 90;
const WEIGHT = { essential: 1, important: 0.86, useful: 0.62 } as const;

const MAIL = new Set(['google-workspace', 'gmail', 'microsoft-365', 'outlook']);
export const isMailbox = (a: Asset) => a.category === 'email' && (!a.serviceId || MAIL.has(a.serviceId));
const inCategories = (...ids: CategoryId[]) => (a: Asset) => ids.includes(a.category);

/** Once an account is in the register, what is recorded there replaces the earlier yes or no answer. */
const REGISTER: Partial<Record<QuestionId, { match: (a: Asset) => boolean; read: (a: Asset) => Answer }>> = {
  'domain-control': { match: inCategories('domain'), read: ownership },
  'hosting-control': { match: inCategories('hosting', 'builder'), read: ownership },
  'code-control': { match: inCategories('code', 'builder'), read: ownership },
  'database-access': { match: inCategories('database'), read: ownership },
  'payments-name': { match: inCategories('payments'), read: ownership },
  'stores-name': { match: inCategories('stores'), read: ownership },
  'email-business': { match: isMailbox, read: ownership },
  'mfa-email': { match: isMailbox, read: twoStep },
  'mfa-hosting': { match: inCategories('hosting', 'builder', 'domain'), read: twoStep },
  'mfa-payments': { match: inCategories('payments'), read: twoStep },
  'recovery-setup': { match: (a) => a.criticality === 'essential', read: (a) => (a.recovery === 'ready' ? 'yes' : a.recovery === 'not_ready' ? 'no' : 'unsure') },
  'password-manager': { match: inCategories('vault'), read: () => 'yes' },
};
function ownership(a: Asset): Answer {
  return a.owner === 'other' ? 'no' : a.owner === 'unknown' ? 'unsure' : 'yes';
}
function twoStep(a: Asset): Answer {
  return a.twoStep === 'off' ? 'no' : a.twoStep === 'unknown' ? 'unsure' : 'yes';
}

export type Known = { answer: Answer; from: 'register' | 'answer'; at: string | null };

/** The best current answer to a question: from the register if it can tell us, otherwise what the founder said. */
export function known(ws: Pick<Workspace, 'assets' | 'facts' | 'backups' | 'access' | 'credentials'>, id: QuestionId, today: string): Known | null {
  const rule = REGISTER[id];
  const assets = rule ? ws.assets.filter(rule.match) : [];
  if (rule && assets.length) {
    const answers = assets.map(rule.read);
    return { answer: answers.includes('no') ? 'no' : answers.includes('unsure') ? 'unsure' : 'yes', from: 'register', at: null };
  }
  if (ws.backups.length && (id === 'backups' || id === 'tested-restore')) {
    const ok = id === 'backups'
      ? ws.backups.every((b) => b.lastBackupOn && daysBetween(b.lastBackupOn, today) <= BACKUP_STALE_DAYS)
      : ws.backups.every((b) => b.lastRestoreOn && daysBetween(b.lastRestoreOn, today) <= b.everyDays);
    return { answer: ok ? 'yes' : 'no', from: 'register', at: null };
  }
  const fact = ws.facts[id];
  return fact ? { answer: fact.answer, from: 'answer', at: fact.confirmedAt } : null;
}

export const BACKUP_STALE_DAYS = 35;
const CREDENTIAL_PATH: Record<Credential['action'], CredentialStage[]> = {
  transfer: ['stored', 'verified', 'cleaned'],
  confirm: ['verified'],
  replace: ['replaced', 'stored', 'verified', 'revoked', 'cleaned'],
  revoke: ['revoked', 'cleaned'],
  review: ['verified'],
  leave: [],
};
const STAGE_LABEL: Record<CredentialStage, string> = {
  stored: 'Stored in your password or secret manager',
  replaced: 'New one created at the provider',
  verified: 'Checked that everything still works',
  revoked: 'Old one cancelled at the provider',
  cleaned: 'Old copies removed by you',
};
/** Checking means something different when the job is to find out, not to move or replace. */
export const stageLabel = (action: Credential['action'], stage: CredentialStage) =>
  (stage === 'verified' && action === 'confirm' ? 'Found out whose account it belongs to' : stage === 'verified' && action === 'review' ? 'Looked at with whoever runs it' : STAGE_LABEL[stage]);
export const stagesFor = (c: Pick<Credential, 'action'>) => CREDENTIAL_PATH[c.action];
export const credentialDone = (c: Credential) => stagesFor(c).every((s) => c.stages[s]);

/** What usually needs to happen to a password or key, going by where copies of it have been. */
export function suggestAction(seenIn: Credential['seenIn']): Credential['action'] {
  // Somebody or something else may hold a copy, and moving yours somewhere safe does nothing about theirs.
  if (seenIn.some((s) => s === 'chat' || s === 'ai' || s === 'code' || s === 'person')) return 'replace';
  return seenIn.length ? 'transfer' : 'leave';
}

export type ReviewState = 'none' | 'current' | 'due' | 'outstanding';
export const REVIEW_STATE: Record<ReviewState, string> = { none: 'Nothing to review', current: 'Current', due: 'Due', outstanding: 'Outstanding' };
/** A founder's own access isn't theirs to review, and somebody on their way out has a leaving checklist instead. */
export function reviewState(person: Person, access: Access[], today: string): ReviewState {
  const active = access.filter((a) => a.personId === person.id && a.status === 'active');
  if (!active.length || person.status !== 'active' || person.kind === 'founder') return 'none';
  if (active.some((a) => a.endsOn && a.endsOn < today) || (person.endsOn && person.endsOn < today)) return 'outstanding';
  if (!person.reviewedAt) return 'due';
  const age = daysBetween(person.reviewedAt, today);
  return age > REVIEW_EVERY_DAYS + 30 ? 'outstanding' : age >= REVIEW_EVERY_DAYS ? 'due' : 'current';
}

/** Whether it's time to look again. Somebody reviewed last week can still be outstanding, if what was decided hasn't been done. */
export const reviewDue = (person: Person, access: Access[], today: string) =>
  ['due', 'outstanding'].includes(reviewState(person, access, today)) && !(person.reviewedAt && daysBetween(person.reviewedAt, today) < REVIEW_EVERY_DAYS);
export const reviewsDue = (ws: Pick<Workspace, 'people' | 'access'>, today: string) => ws.people.filter((p) => reviewDue(p, ws.access, today));

/** Who holds an account, by name when we have one. */
export const holder = (a: Asset, ws: Pick<Workspace, 'people'>) => (a.owner === 'other' ? (ws.people.find((p) => p.id === a.ownerPersonId)?.name ?? 'Someone else') : OWNERS[a.owner]);

export type AssetState = 'action' | 'confirm' | 'ok';
export const ASSET_STATE: Record<AssetState, string> = { action: 'Something to do', confirm: 'Details to confirm', ok: 'In order' };
export function assetState(a: Asset, today: string): AssetState {
  if (a.owner === 'other' || a.twoStep === 'off' || a.storage === 'elsewhere' || a.recovery === 'not_ready' || (a.renewsOn && a.renewsOn <= addDays(today, 14))) return 'action';
  return unknowns(a).length ? 'confirm' : 'ok';
}

/** left: something's wrong, and somebody has decided to live with it. */
export type AssetStanding = { kind: Level | 'left' | 'confirm' | 'ok'; word: string };
/** How an account stands. With something to do, it's how serious the worst of it is. */
export function assetStanding(a: Asset, open: readonly Pick<Task, 'assetId' | 'priority'>[], today: string): AssetStanding {
  const mine = open.filter((t) => t.assetId === a.id);
  if (mine.length) { const level = levelOf(Math.max(...mine.map((t) => t.priority))); return { kind: level, word: LEVELS[level] }; }
  const state = assetState(a, today);
  return state === 'action' ? { kind: 'left', word: 'Left as it is' } : { kind: state, word: ASSET_STATE[state] };
}
export function unknowns(a: Asset): string[] {
  return [
    a.owner === 'unknown' && 'who the account belongs to',
    a.twoStep === 'unknown' && 'whether two-step sign-in is on',
    a.recovery === 'unknown' && 'whether you could get back in if you were locked out',
    a.storage === 'unknown' && 'where the sign-in is kept',
  ].filter((x): x is string => Boolean(x));
}

/* ---------- The rules ---------- */

function assetTasks(a: Asset, ws: Workspace, today: string): Derived[] {
  const out: Derived[] = [];
  const service = serviceById(a.serviceId);
  const scale = (n: number) => Math.round(n * WEIGHT[a.criticality]);
  const add = (rule: string, t: Partial<Derived> & Pick<Derived, 'title' | 'why' | 'steps' | 'area' | 'priority'>) =>
    out.push({ key: `asset:${a.id}:${rule}`, effort: null, assetId: a.id, personId: null, dueOn: null, link: `/app/accounts/${a.id}`, resolve: null, ...t });

  if (a.owner === 'other') {
    const holder = ws.people.find((p) => p.id === a.ownerPersonId);
    add('owner', {
      title: `Move ${a.name} into an account the business controls`,
      why: `${holder ? holder.name : 'Someone else'} holds this account. They could change it, close it or become unreachable.`,
      steps: [
        `Agree with ${holder ? holder.name : 'the current holder'} when the transfer will happen.`,
        service?.transfer ? `Follow ${service.name}’s own transfer steps.${service.transfer.note ? ` ${service.transfer.note}` : ''}` : 'Ask the provider how to transfer the account or change its owner.',
        'Sign in yourself, then change the password and the recovery details.',
      ],
      area: 'ownership', effort: 'days', priority: scale(94), resolve: { set: 'asset', id: a.id, patch: { owner: 'business', ownerPersonId: null } },
    });
  }
  if (a.hacked) {
    const { title, domain, sure } = a.hacked;
    add('hacked', {
      title: sure ? `Act on the break-in at ${title}` : `Check whether ${a.name} is with the company that was hacked`,
      why: `${title} (${domain}) was hacked in or around ${when(a.hacked)}. What was taken: ${taken(a.hacked) || 'they don’t say'}.`,
      steps: [
        ...(sure ? [] : [`Look at ${domain}. If that isn’t the company you use, there’s nothing to do. Mark this as done.`]),
        `Go to ${domain} yourself, not through a link in an email, and change the password. If it’s been used anywhere else, change it there too.`,
        'Look at who can get in, and sign out anybody and anything you don’t know. If it’s given you keys, make new ones and cancel the old ones.',
        `If it holds your customers’ details, ask ${title} whether they were taken. If they were, you may have 72 hours to tell the Information Commission (ICO).`,
      ],
      area: 'credentials', effort: 'minutes', priority: scale(!sure ? 82 : passwordsTaken(a.hacked) ? 97 : 86), resolve: { set: 'asset', id: a.id, patch: { hacked: null } },
    });
  }
  if (a.twoStep === 'off') {
    add('two-step', {
      title: `Turn on two-step sign-in for ${a.name}`,
      why: 'Without it, a guessed or leaked password is all somebody needs.',
      steps: [
        service?.passkey ? 'Add a passkey if you can. It is quicker than a code and cannot be tricked out of you.' : 'Use an authenticator app rather than text messages where there is a choice.',
        service?.recovery?.note ?? 'Save the recovery codes somewhere that is not your phone.',
        'Ask everyone else with access to do the same.',
      ],
      area: 'authentication', effort: 'minutes', priority: scale(isMailbox(a) ? 99 : 92), resolve: { set: 'asset', id: a.id, patch: { twoStep: 'on' } },
    });
  }
  if (a.storage === 'elsewhere') {
    add('storage', {
      title: `Move the ${a.name} password into your password manager`,
      why: 'Notes, browsers and messages are easy to copy and hard to take back.',
      steps: [
        'Save it in your password manager and check you can sign in with the saved copy.',
        'If it was ever sent to anyone or written in a shared document, change the password as well.',
        'Then remove the old copies yourself.',
      ],
      area: 'credentials', effort: 'minutes', priority: scale(72), resolve: { set: 'asset', id: a.id, patch: { storage: 'vault' } },
    });
  }
  if (a.recovery === 'not_ready') {
    add('recovery', {
      title: `Set up a way back into ${a.name}`,
      why: 'If you lose your phone or forget the password, you could be locked out for weeks.',
      steps: [
        service?.recovery?.note ?? 'Create recovery codes in the account’s security settings and save them away from your phone.',
        'Check the recovery email and phone number are current and belong to the business.',
        'Add a second person as an owner or administrator if the service allows it.',
      ],
      area: 'continuity', effort: 'minutes', priority: scale(76), resolve: { set: 'asset', id: a.id, patch: { recovery: 'ready' } },
    });
  }
  const missing = unknowns(a);
  if (missing.length) {
    add('confirm', {
      title: `Check the details for ${a.name}`,
      why: `You have not recorded ${listOf(missing)}.`,
      steps: ['Sign in to the account and look at its security and team settings.', 'Record what you find. “No” is a useful answer.'],
      area: a.owner === 'unknown' ? 'ownership' : 'authentication', effort: 'minutes',
      priority: scale(a.owner === 'unknown' ? 79 : a.twoStep === 'unknown' ? 74 : 56),
    });
  }
  if (a.renewsOn && a.renewsOn <= addDays(today, 30)) {
    const left = daysBetween(today, a.renewsOn);
    add('renewal', {
      title: left < 0 ? `Check whether ${a.name} was renewed` : `Renew ${a.name} before ${formatDay(a.renewsOn)}`,
      why: a.category === 'domain' ? 'If a domain lapses, your website and email stop, and someone else can buy it.' : 'If it lapses, the service can stop without warning.',
      steps: ['Check automatic renewal is on and the payment card is valid.', 'Check the renewal emails go to an address you read.', 'Record the new renewal date here.'],
      area: 'ownership', effort: 'minutes', priority: scale(left <= 7 ? 98 : left <= 14 ? 88 : 70), dueOn: a.renewsOn,
    });
  }
  return out;
}

/** General advice stops once the specific records it asks for exist. */
function covered(ws: Workspace, id: QuestionId, today: string): boolean {
  if (known(ws, id, today)?.from === 'register') return true;
  const seen = (place: 'chat' | 'notes' | 'ai') => ws.credentials.some((c) => c.seenIn.includes(place));
  if (id === 'shared-in-chat') return seen('chat');
  if (id === 'stored-in-notes') return seen('notes');
  if (id === 'pasted-into-ai') return seen('ai');
  if (id === 'outside-admin' || id === 'remove-access') return ws.access.some((a) => a.status === 'active');
  return false;
}

/** Where the record behind an answer is kept, so it can be corrected there. */
export const FACT_LINK: Partial<Record<QuestionId, string>> = {
  'domain-control': '/app/accounts', 'hosting-control': '/app/accounts', 'code-control': '/app/accounts', 'database-access': '/app/accounts',
  'payments-name': '/app/accounts', 'stores-name': '/app/accounts', 'email-business': '/app/accounts', 'mfa-email': '/app/protection',
  'mfa-hosting': '/app/protection', 'mfa-payments': '/app/protection', 'password-manager': '/app/credentials/vault',
  'shared-in-chat': '/app/credentials', 'stored-in-notes': '/app/credentials', 'pasted-into-ai': '/app/credentials', 'api-inventory': '/app/credentials',
  'shared-logins': '/app/people', 'outside-admin': '/app/people', 'remove-access': '/app/people',
  'recovery-setup': '/app/protection', backups: '/app/recovery#backups', 'tested-restore': '/app/recovery#backups', 'recovery-plan': '/app/recovery', 'second-person': '/app/recovery', 'cofounder-leaves': '/app/recovery',
  'handover-doc': '/app/reports/handover', 'review-before-release': '/app/help', 'data-isolation': '/app/help', 'keys-in-code': '/app/help',
};

function factTasks(ws: Workspace, today: string): Derived[] {
  return QUESTIONS.flatMap(({ id }) => {
    const fact = ws.facts[id];
    const q = question(id);
    if (!fact || covered(ws, id, today)) return [];
    const gap = gapFor(q, fact.answer);
    if (!gap) return [];
    return [{
      key: `fact:${id}`, title: q.gap.title, why: `${gapStatement(gap)} ${q.gap.why}`, steps: q.gap.steps, area: q.area, effort: q.gap.effort,
      priority: gap.priority, assetId: null, personId: null, dueOn: null, link: FACT_LINK[id] ?? null, resolve: { set: 'fact' as const, id, answer: q.good },
    }];
  });
}

function peopleTasks(ws: Workspace, today: string): Derived[] {
  const out: Derived[] = [];
  const leaving = new Set(ws.offboardings.filter((o) => o.status === 'open').map((o) => o.personId));
  for (const p of ws.people) {
    if (p.status === 'left' || leaving.has(p.id)) continue;
    const link = `/app/people/${p.id}`;
    const active = ws.access.filter((a) => a.personId === p.id && a.status === 'active');
    if (p.endsOn && p.endsOn <= addDays(today, 14)) {
      const past = p.endsOn < today;
      out.push({
        key: `person:${p.id}:leaving`, title: `Plan ${p.name}’s departure`,
        why: past ? `Their end date was ${formatDay(p.endsOn)} and nobody has recorded that their access was removed.` : `They are due to finish on ${formatDay(p.endsOn)}.`,
        steps: ['Start the offboarding checklist. It lists every service they can reach.', 'Work through it with them if you can, before their last day.'],
        area: 'developer', effort: 'hours', priority: past ? 95 : 84, assetId: null, personId: p.id, dueOn: p.endsOn, link, resolve: null,
      });
      continue;
    }
    for (const a of active) {
      if (!a.endsOn || a.endsOn >= today) continue;
      const asset = ws.assets.find((x) => x.id === a.assetId);
      if (!asset) continue;
      const service = serviceById(asset.serviceId);
      const last = ws.decisions.find((d) => d.personId === p.id && d.assetId === a.assetId);
      const decided = last?.decision === 'remove' ? last : null;
      out.push({
        key: `access:${a.id}:expired`, title: `Remove ${p.name}’s access to ${asset.name}`,
        why: decided ? `You decided on ${formatDay(decided.at)} that they no longer need it.` : `It was meant to be temporary and ended on ${formatDay(a.endsOn)}.`,
        steps: [`Open the team settings in ${service?.name ?? asset.name} and remove ${p.name}.`, 'Replace any shared password or key they used there.', 'If they still need it, set a new end date instead.'],
        area: 'developer', effort: 'minutes', priority: 91, assetId: asset.id, personId: p.id, dueOn: a.endsOn, link, resolve: { set: 'access', id: a.id },
      });
    }
    const state = reviewState(p, ws.access, today);
    if ((state === 'due' || state === 'outstanding') && !active.some((a) => a.endsOn && a.endsOn < today)) {
      out.push({
        key: `person:${p.id}:review`, title: `Review what ${p.name} can reach`,
        why: p.reviewedAt ? `You last reviewed it on ${formatDay(p.reviewedAt)}.` : `They have access to ${plural(active.length, 'service')} and it has never been reviewed.`,
        steps: ['For each service, decide whether they still need it and at what level.', 'Remove what they do not need, and record the decision.'],
        area: 'developer', effort: 'minutes', priority: state === 'outstanding' ? 81 : p.kind === 'developer' || p.kind === 'agency' ? 68 : 60,
        assetId: null, personId: p.id, dueOn: null, link: `/app/people/reviews`, resolve: null,
      });
    }
  }
  for (const o of ws.offboardings) {
    if (o.status !== 'open') continue;
    const person = ws.people.find((p) => p.id === o.personId);
    const todo = o.steps.filter((s) => s.status === 'todo').length;
    const awaiting = o.steps.filter((s) => s.status === 'awaiting').length;
    if (!person || todo + awaiting === 0) continue;
    out.push({
      key: `offboarding:${o.id}`, title: `Finish offboarding ${person.name}`,
      why: [todo && `${plural(todo, 'step')} still to do`, awaiting && `${awaiting} waiting for you to confirm`].filter(Boolean).join(', ').concat('.'),
      steps: ['Open the checklist and work down it.', 'Confirm each step only when you have seen for yourself that it is done.'],
      area: 'developer', effort: 'hours', priority: o.endsOn <= today ? 96 : 82, assetId: null, personId: person.id, dueOn: o.endsOn, link: `/app/people/${person.id}/offboarding`, resolve: null,
    });
  }
  return out;
}

const CREDENTIAL_PRIORITY: Record<Credential['action'], number> = { replace: 85, revoke: 75, confirm: 70, transfer: 66, review: 60, leave: 0 };
const CREDENTIAL_TITLE: Record<Credential['action'], (l: string) => string> = {
  replace: (l) => `Replace ${l}`, revoke: (l) => `Cancel ${l}`, confirm: (l) => `Find out who owns ${l}`,
  transfer: (l) => `Move ${l} into your password or secret manager`, review: (l) => `Review ${l} before changing it`, leave: (l) => l,
};
function credentialTasks(ws: Workspace): Derived[] {
  return ws.credentials.filter((c) => c.action !== 'leave' && !credentialDone(c)).map((c) => {
    const exposed = c.seenIn.some((s) => s !== 'browser');
    return {
      key: `credential:${c.id}`, title: CREDENTIAL_TITLE[c.action](c.label),
      why: c.action === 'replace' && exposed ? 'Copies of it exist where you cannot control them. Storing it safely does not cancel those copies.' : `${CREDENTIAL_ACTIONS[c.action].meaning}.`,
      steps: stagesFor(c).filter((s) => !c.stages[s]).map((s) => `${stageLabel(c.action, s)}.`),
      area: 'credentials' as const, effort: 'minutes' as const, priority: CREDENTIAL_PRIORITY[c.action] + (c.action === 'replace' && exposed ? 5 : 0),
      assetId: c.assetId, personId: null, dueOn: null, link: `/app/credentials/${c.id}`, resolve: null,
    };
  });
}

function backupTasks(b: Backup, today: string): Derived[] {
  const out: Derived[] = [];
  const base = { area: 'continuity' as const, assetId: b.assetId, personId: null, link: '/app/recovery#backups', dueOn: null };
  if (!b.lastBackupOn || daysBetween(b.lastBackupOn, today) > BACKUP_STALE_DAYS) {
    out.push({ ...base, key: `backup:${b.id}:running`, title: `Check the backup of ${b.what} is still running`,
      why: b.lastBackupOn ? `The last one you recorded was on ${formatDay(b.lastBackupOn)}.` : 'You have not recorded a successful backup yet.',
      steps: ['Open the backup and look at the date of the newest copy.', 'Check its size looks right. An empty backup is a common surprise.'],
      effort: 'minutes', priority: 83, resolve: { set: 'backup', id: b.id, field: 'lastBackupOn' } });
  }
  if (!b.lastRestoreOn || daysBetween(b.lastRestoreOn, today) > b.everyDays) {
    out.push({ ...base, key: `backup:${b.id}:restore`, title: `Test restoring ${b.what}`,
      why: b.lastRestoreOn ? `You last tested it on ${formatDay(b.lastRestoreOn)}.` : 'You have not recorded a restore test yet, so you cannot be sure the backup works.',
      steps: question('tested-restore').gap.steps, effort: 'hours', priority: 64, resolve: { set: 'backup', id: b.id, field: 'lastRestoreOn' } });
  }
  return out;
}

const SEVERITY_PRIORITY = { critical: 97, high: 89, medium: 67, low: 45 } as const;
function reviewTasks(ws: Workspace): Derived[] {
  const base = { area: 'application' as const, effort: null, assetId: null, personId: null, dueOn: null, resolve: null };
  return [
    ...ws.findings.filter((f) => f.publishedAt && (f.status === 'confirmed' || f.status === 'proposed')).map((f) => ({
      ...base, key: `finding:${f.id}`, title: f.status === 'proposed' ? `Decide on the fix for: ${f.title}` : `Plan a fix for: ${f.title}`,
      why: f.impact, steps: f.status === 'proposed' ? ['Read the proposed correction.', 'Approve it, or accept the risk and record why.'] : ['Read the finding and its evidence.', 'Decide who will fix it.'],
      priority: SEVERITY_PRIORITY[f.severity], link: `/app/help/findings/${f.id}`,
    })),
    ...ws.requests.filter((r) => r.status === 'quoted').map((r) => ({
      ...base, key: `request:${r.id}:quote`, title: 'Read and approve your quote', why: 'We have agreed a scope and price. Nothing starts until you approve it.',
      steps: ['Check the scope says what you expect, and what it leaves out.', 'Approve it, or send us a message.'], priority: 71, link: `/app/help/${r.id}`,
    })),
  ];
}

/** What we saw from outside that's worth somebody's time. The small things stay on the website's own page. */
const problemTasks = (ws: Workspace): Derived[] => ws.problems.filter((p) => needsDoing(p) && p.severity !== 'low').flatMap((p) => {
  const site = ws.websites.find((w) => w.id === p.websiteId);
  if (!site) return [];
  // Two websites on one domain share its records, so the same thing is seen twice. It's one job.
  const already = ws.websites.slice(0, ws.websites.indexOf(site)).some((w) => w.domain === site.domain && ws.problems.some((q) => q.websiteId === w.id && q.rule === p.rule && q.key === p.key && q.place === p.place && !q.fixedAt));
  if (already) return [];
  const { title, why, fix, area, effort } = wordsFor(p, site.host);
  return [{ key: `problem:${p.id}`, title, why: `On ${site.host}. ${why}`, steps: fix, area, effort, priority: SEVERITY_PRIORITY[p.severity], assetId: null, personId: null, dueOn: null, link: `/app/websites/${site.id}#${p.id}`, resolve: null }];
});

export function deriveTasks(ws: Workspace, today: string): Derived[] {
  return [
    ...ws.assets.flatMap((a) => assetTasks(a, ws, today)),
    ...factTasks(ws, today),
    ...peopleTasks(ws, today),
    ...credentialTasks(ws),
    ...ws.backups.flatMap((b) => backupTasks(b, today)),
    ...reviewTasks(ws),
    ...problemTasks(ws),
  ].sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
}

/* ---------- Reading the plan ---------- */

export const isOpen = (t: Task) => t.status === 'open' || t.status === 'waiting';
export const byPriority = (a: Task, b: Task) => b.priority - a.priority || (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9') || a.title.localeCompare(b.title);
export const openTasks = (ws: Pick<Workspace, 'tasks'>) => ws.tasks.filter(isOpen).sort(byPriority);

/** pressing: how many are high or urgent. worst: the highest score among what's open. */
export type AreaState = { area: AreaId; status: Status; open: number; pressing: number; worst: number; note: string };

export function areaStates(ws: Workspace, today: string): AreaState[] {
  const open = openTasks(ws);
  const answered = new Set(QUESTIONS.filter((q) => known(ws, q.id, today)).map((q) => q.area));
  const reviewed = ws.requests.filter((r) => r.kind === 'review' && (r.status === 'delivered' || r.status === 'closed')).map((r) => r.createdAt).sort().at(-1);
  return AREA_IDS.map((area) => {
    const mine = open.filter((t) => t.area === area);
    const urgent = mine.filter((t) => t.priority >= HIGH).length;
    const state = { area, open: mine.length, pressing: urgent, worst: Math.max(0, ...mine.map((t) => t.priority)) };
    if (area === 'application' && !reviewed) {
      const note = ws.websites.some((w) => w.steps.front) ? 'Checked from outside, but not independently reviewed.' : 'Not independently reviewed.';
      return { ...state, status: urgent ? 'attention' : 'unverified', note: mine.length ? `${plural(mine.length, 'open task')}. ${note}` : note };
    }
    if (!answered.has(area) && !mine.length) return { ...state, status: 'not_asked', note: 'Nothing recorded yet.' };
    const status: Status = urgent ? 'attention' : mine.length ? 'improve' : 'good';
    return { ...state, status, note: mine.length ? plural(mine.length, 'open task') + '.' : 'Nothing recorded here needs action.' };
  });
}
