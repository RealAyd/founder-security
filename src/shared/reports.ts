import { AREAS, EFFORTS, standing } from './assessment/types.ts';
import { question } from './assessment/questions.ts';
import { areaStanding, evaluate, gapStatement, notAsked, type Answers } from './assessment/engine.ts';
import type { Check } from './assessment/checks.ts';
import type { Context } from './assessment/types.ts';
import { CATEGORIES } from './catalogue/categories.ts';
import { serviceById } from './catalogue/services.ts';
import { addDays, dayOf, formatDay, formatMonth, listOf, plural } from './dates.ts';
import { HIGH, LEVELS, levelOf } from './levels.ts';
import {
  ACCESS_LEVELS, CRITICALITY, DECISIONS, FINDING_STATUS, PERSON_KINDS, RECOVERY, SEVERITIES, STORAGE, TWO_STEP, VERIFICATION, type Asset, type Workspace,
} from './model.ts';
import { READINESS, RECOVERY_AREAS, readiness, scenarioStates } from './recovery.ts';
import { areaStates, assetStanding, holder, isOpen, known, openTasks } from './tasks.ts';
import { needsDoing } from './watch/types.ts';

/** A report is plain data, so the screen, the PDF and the printed page always say the same thing. */
export type Block =
  | { type: 'text'; text: string }
  | { type: 'note'; text: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'checklist'; items: { text: string; done?: boolean }[] }
  | { type: 'table'; columns: { label: string; width: number }[]; rows: string[][]; empty: string }
  | { type: 'action'; title: string; meta: string; why: string; steps: string[] };
export type Section = { title: string; intro?: string; blocks: Block[] };
export type Report = { id: ReportId; title: string; subject: string; date: string; summary: string; sections: Section[]; footer: string };

export const REPORTS = {
  'action-plan': { title: 'Security action plan', about: 'Everything to do, in order, with steps you can follow yourself.' },
  ownership: { title: 'Digital ownership register', about: 'Every account the business depends on, who holds it and how it is protected.' },
  recovery: { title: 'Recovery readiness report', about: 'Whether you could keep going after losing a phone, a laptop or a key person.' },
  emergency: { title: 'Emergency document', about: 'What someone you trust needs to know if you cannot be reached. Contains no passwords.' },
  handover: { title: 'Technical handover checklist', about: 'What to give a new developer, and what to get from the last one.' },
  progress: { title: 'Monthly progress report', about: 'What changed, what was put right and what still needs attention.' },
} as const;
export type ReportId = keyof typeof REPORTS;
export const isReportId = (id: string): id is ReportId => id in REPORTS;

const LIMITS = 'It is not a technical security assessment, and it does not show that any system is secure.';
const STATED = `This report is based on what your team has recorded. ${LIMITS}`;
/** For the reports that take in what we saw on their websites as well. */
const AND_SEEN = `This report is based on what your team has recorded, and on what we could see of your websites from outside. ${LIMITS}`;
const table = (columns: [string, number][], rows: string[][], empty: string): Block => ({ type: 'table', columns: columns.map(([label, width]) => ({ label, width })), rows, empty });

/* ---------- From the public checks, without an account ---------- */

export function checkReport(check: Check, answers: Answers, ctx: Context, date = dayOf()): Report {
  const result = evaluate(answers, ctx, check.questions);
  const action = (g: (typeof result.gaps)[number]): Block => ({ type: 'action', title: g.question.gap.title, meta: EFFORTS[g.question.gap.effort], why: `${gapStatement(g)} ${g.question.gap.why}`, steps: [...g.question.gap.steps] });
  const rest = result.gaps.slice(3);
  const leftOut = notAsked(result);
  return {
    id: 'action-plan', title: 'Your security action plan', subject: check.name, date,
    summary: result.gaps.length ? `You answered ${plural(result.answered, 'question')} and we found ${plural(result.gaps.length, 'thing')} to act on.` : `You answered ${plural(result.answered, 'question')} and nothing in your answers needs action.`,
    sections: [
      { title: 'Where you stand', blocks: [table([['Area', 32], ['Status', 29], ['What we based it on', 39]], result.areas.filter((a) => a.status !== 'not_asked').map((a) => [AREAS[a.area].label, areaStanding(a).word, a.summary]), ''), ...(leftOut ? [{ type: 'text' as const, text: leftOut }] : [])] },
      ...(result.top.length ? [{ title: result.top.length === 1 ? 'Do this first' : `Do these ${result.top.length} first`, blocks: result.top.map(action) }] : []),
      ...(rest.length ? [{ title: 'Then work through these', blocks: rest.map(action) }] : []),
      ...(result.strengths.length ? [{ title: 'Already in place, from your answers', blocks: [{ type: 'list' as const, items: result.strengths.map((q) => q.ok) }] }] : []),
    ],
    footer: 'Based only on your answers. This is not a technical security assessment.',
  };
}

/* ---------- From the register ---------- */

const byCategory = (ws: Workspace) => {
  const order = Object.keys(CATEGORIES);
  return [...ws.assets].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.name.localeCompare(b.name));
};
const admins = (a: Asset, ws: Workspace) => ws.access.filter((x) => x.assetId === a.id && x.status === 'active' && x.level !== 'member').map((x) => ws.people.find((p) => p.id === x.personId)?.name).filter(Boolean).join(', ');

export const REGISTER_COLUMNS = [
  'Account', 'Service', 'Category', 'Project', 'Owner', 'Responsible person', 'Administrators', 'Recovery contact', 'Two-step sign-in', 'Recovery', 'Sign-in kept',
  'Importance', 'Last access review', 'Renewal date', 'Verification', 'Status', 'Open tasks',
] as const;
export function registerRows(ws: Workspace, today: string): string[][] {
  const open = openTasks(ws);
  return byCategory(ws).map((a) => [
    a.name, serviceById(a.serviceId)?.name ?? '', CATEGORIES[a.category].label, ws.projects.find((p) => p.id === a.projectId)?.name ?? '', holder(a, ws),
    ws.people.find((p) => p.id === a.responsiblePersonId)?.name ?? '', admins(a, ws), a.recoveryContact, TWO_STEP[a.twoStep], RECOVERY[a.recovery], STORAGE[a.storage],
    CRITICALITY[a.criticality].split(':')[0]!, a.reviewedAt?.slice(0, 10) ?? '', a.renewsOn ?? '', VERIFICATION[a.verification], assetStanding(a, open, today).word,
    String(ws.tasks.filter((t) => isOpen(t) && t.assetId === a.id).length),
  ]);
}

/** A cell that begins with one of these can run as a formula when a spreadsheet opens the file. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const cell = (v: string) => { const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

export function buildReport(id: ReportId, ws: Workspace, today = dayOf(), month = today.slice(0, 7)): Report {
  const head = { id, title: REPORTS[id].title, subject: ws.business.name, date: today, footer: ws.websites.length && (id === 'action-plan' || id === 'progress') ? AND_SEEN : STATED };
  const open = openTasks(ws);
  const actions = (list: typeof open): Block[] => list.map((t) => ({
    type: 'action', title: t.title, steps: t.steps, why: t.why,
    meta: [t.priority >= HIGH && LEVELS[levelOf(t.priority)], t.effort && EFFORTS[t.effort], t.dueOn && `Due ${formatDay(t.dueOn)}`, t.assigneeId && `Given to ${ws.members.find((m) => m.userId === t.assigneeId)?.name ?? 'a team member'}`].filter(Boolean).join('. '),
  }));

  switch (id) {
    case 'action-plan': {
      return {
        ...head,
        summary: open.length ? `There ${open.length === 1 ? 'is' : 'are'} ${plural(open.length, 'open task')}.` : 'There are no open tasks. Keep the register up to date and this plan will tell you when something changes.',
        sections: [
          { title: 'Where you stand', blocks: [table([['Area', 32], ['Status', 29], ['Basis', 39]], areaStates(ws, today).map((s) => [AREAS[s.area].label, standing(s.status, s.worst).word, s.note]), '')] },
          ...(open.length ? [{ title: 'Do these first', blocks: actions(open.slice(0, 3)) }] : []),
          ...(open.length > 3 ? [{ title: 'Then work through these', blocks: actions(open.slice(3)) }] : []),
        ],
      };
    }
    case 'ownership': {
      const outside = ws.assets.filter((a) => a.owner === 'other');
      const unclear = ws.assets.filter((a) => a.owner === 'unknown');
      return {
        ...head,
        summary: `${plural(ws.assets.length, 'account')} recorded. ${outside.length} held by someone outside the business’s control, ${unclear.length} with no confirmed owner.`,
        sections: [
          { title: 'Accounts', blocks: [table([['Account', 25], ['Category', 17], ['Owner', 18], ['Two-step sign-in', 14], ['Recovery', 12], ['Verification', 14]], byCategory(ws).map((a) => [a.name, CATEGORIES[a.category].label, holder(a, ws), TWO_STEP[a.twoStep], RECOVERY[a.recovery], VERIFICATION[a.verification]]), 'No accounts recorded yet.')] },
          { title: 'Who can reach what', blocks: [table([['Person', 24], ['Role', 16], ['Service', 28], ['Level', 18], ['Until', 14]], ws.access.filter((x) => x.status === 'active').map((x) => {
            const p = ws.people.find((y) => y.id === x.personId);
            return [p?.name ?? '', p ? PERSON_KINDS[p.kind] : '', ws.assets.find((a) => a.id === x.assetId)?.name ?? '', ACCESS_LEVELS[x.level], x.endsOn ? formatDay(x.endsOn, 'short') : 'No end date'];
          }), 'No access recorded yet.')] },
          { title: 'What the verification column means', blocks: [{ type: 'list', items: ['Stated by you: somebody on your team entered it and it has not been checked.', 'Evidence recorded: a note or link has been saved that supports it.', 'Confirmed by a team member: the person responsible has confirmed it.', 'Checked by our reviewer: one of our reviewers has seen it as part of agreed work.'] }] },
        ],
      };
    }
    case 'recovery': {
      const states = scenarioStates(ws, today);
      const q = (s: string) => question(s as never);
      return {
        ...head, summary: 'Could the business continue if you lost your phone, your laptop or your technical co-founder tomorrow?',
        sections: [
          { title: 'Readiness by area', blocks: [table([['Area', 42], ['Status', 24], ['Last confirmed', 34]], RECOVERY_AREAS.filter((r) => { const x = q(r.question); return !x.when || x.when(ws.business.context); }).map((r) => { const k = known(ws, r.question, today); return [r.label, READINESS[readiness(r.question, k)], k?.at ? formatDay(k.at) : k ? 'From your register' : 'Never']; }), '')] },
          ...states.map((s) => ({ title: `If: ${s.title.charAt(0).toLowerCase()}${s.title.slice(1)}`, intro: `${s.test} ${s.verdict}.`, blocks: [{ type: 'checklist' as const, items: s.items.map((i) => ({ text: i.state === 'ready' ? q(i.id).ok : q(i.id).gap.title, done: i.state === 'ready' })) }] })),
          { title: 'Backups', blocks: [table([['What', 30], ['Where', 26], ['Last backup', 22], ['Last restore test', 22]], ws.backups.map((b) => [b.what, b.where || 'Not recorded', formatDay(b.lastBackupOn, 'short'), formatDay(b.lastRestoreOn, 'short')]), 'No backups recorded yet.')] },
          ...(open.some((t) => t.area === 'continuity') ? [{ title: 'What to do next', blocks: actions(open.filter((t) => t.area === 'continuity')) }] : []),
        ],
      };
    }
    case 'emergency': {
      const essential = byCategory(ws).filter((a) => a.criticality === 'essential');
      return {
        ...head, summary: 'Give this to someone you trust. Print it, or keep it somewhere they can reach without your phone or laptop.',
        sections: [
          { title: 'First, read this', blocks: [{ type: 'list', ordered: true, items: ['Stay calm. Most problems get worse through rushing.', 'Call the first person on the contact list below.', 'Do not delete anything or change passwords until you know what has happened.', 'If money or customer information may be affected, write down what you see and when.'] }] },
          { title: 'Who to contact', blocks: [table([['Name', 28], ['Call them when', 40], ['How to reach them', 32]], ws.contacts.map((c) => [c.name, c.purpose, c.reach]), 'No emergency contacts recorded yet. Add at least one before you share this.')] },
          { title: 'What the business depends on', blocks: [table([['Account', 28], ['What it does', 26], ['Held by', 22], ['Recovery contact', 24]], essential.map((a) => [a.name, CATEGORIES[a.category].hint, holder(a, ws), a.recoveryContact || 'Not recorded']), 'No essential accounts recorded yet.')] },
          { title: 'Where passwords are kept', blocks: [{ type: 'text', text: ws.assets.some((a) => a.category === 'vault') ? `Passwords are in ${ws.assets.filter((a) => a.category === 'vault').map((a) => a.name).join(' and ')}. Ask the emergency contact how to request access. This document deliberately contains no passwords or codes.` : 'No password manager is recorded. This document deliberately contains no passwords or codes.' }] },
          { title: 'Backups', blocks: [table([['What', 40], ['Where', 34], ['Last backup', 26]], ws.backups.map((b) => [b.what, b.where || 'Not recorded', formatDay(b.lastBackupOn, 'short')]), 'No backups recorded yet.')] },
          { title: 'If you think a crime has been committed', blocks: [{ type: 'text', text: 'In England, Wales and Northern Ireland, report cyber crime and fraud at reportfraud.police.uk or on 0300 123 2040. In Scotland, call Police Scotland on 101. If customers’ personal information may be affected, the Information Commission (ICO) may need to be told within 72 hours.' }] },
        ],
        footer: 'Contains no passwords, keys or recovery codes. Review it every six months and whenever someone joins or leaves.',
      };
    }
    case 'handover': {
      const has = (qid: string) => { const k = known(ws, qid as never, today); return k ? readiness(qid as never, k) === 'ready' : false; };
      return {
        ...head, summary: 'Use this when a developer joins, leaves or hands over to someone else.',
        sections: [
          ...ws.projects.map((p) => ({ title: p.name, blocks: [{ type: 'text' as const, text: [p.description, p.url && `Address: ${p.url}`].filter(Boolean).join(' ') || 'No description recorded yet.' }] })),
          { title: 'Services the new developer will need', blocks: [table([['Service', 26], ['Used for', 34], ['Account held by', 22], ['Ask for access', 18]], byCategory(ws).filter((a) => !['marketing', 'documents'].includes(a.category)).map((a) => [a.name, CATEGORIES[a.category].hint, holder(a, ws), ws.people.find((x) => x.id === a.responsiblePersonId)?.name ?? 'You']), 'No accounts recorded yet.')] },
          { title: 'Get this from the outgoing developer', blocks: [{ type: 'checklist', items: [
            { text: 'The complete source code, with its history, in an account the business owns', done: has('code-control') },
            { text: 'How to run the application on a new computer' }, { text: 'How to release an update, step by step', done: has('release-alone') },
            { text: 'A list of every environment setting and key by name, without the values', done: has('api-inventory') },
            { text: 'Scheduled jobs, background tasks and anything that runs on its own' }, { text: 'Known faults and unfinished work' },
            { text: 'Where backups are and how to restore one', done: has('tested-restore') }, { text: 'Which parts were generated with AI tools and have not been reviewed' },
          ] }] },
          { title: 'Give this to the new developer', blocks: [{ type: 'checklist', items: [{ text: 'Their own sign-in to each service, with only the access they need' }, { text: 'An end date for that access, recorded in your register' }, { text: 'Keys through your password manager or hosting settings, never by message' }, { text: 'A test environment with made-up data', done: has('separate-testing') }, { text: 'A written agreement that the business owns the code they write' }] }] },
          { title: 'Finish safely', blocks: [{ type: 'checklist', items: [{ text: 'The new developer has released one small change without help' }, { text: 'The outgoing developer’s access has been removed from every service' }, { text: 'Shared passwords and keys have been replaced' }] }] },
        ],
        footer: 'Contains no passwords or keys. Share those only through a password manager.',
      };
    }
    case 'progress': {
      const inMonth = (at: string | null) => at?.slice(0, 7) === month;
      const done = ws.tasks.filter((t) => t.status === 'done' && inMonth(t.closedAt));
      const fresh = ws.tasks.filter((t) => isOpen(t) && inMonth(t.createdAt));
      const older = open.filter((t) => !inMonth(t.createdAt));
      const dismissed = ws.tasks.filter((t) => t.status === 'dismissed' && inMonth(t.closedAt));
      const decisions = ws.decisions.filter((d) => inMonth(d.at));
      const stated = ws.assets.filter((a) => a.verification === 'stated');
      const unanswered = scenarioStates(ws, today).flatMap((s) => s.items).filter((i) => i.state === 'unanswered').length;
      const names = (list: { title: string }[]) => list.map((t) => t.title);
      const added = ws.assets.filter((a) => inMonth(a.createdAt));
      const changed = [
        ...(added.length ? [`${plural(added.length, 'account')} added to the register: ${listOf(added.map((a) => a.name))}.`] : []),
        ...decisions.map((d) => `${ws.people.find((p) => p.id === d.personId)?.name ?? 'Someone'}’s access to ${ws.assets.find((a) => a.id === d.assetId)?.name ?? 'a service'} was reviewed: ${DECISIONS[d.decision].charAt(0).toLowerCase()}${DECISIONS[d.decision].slice(1)}.`),
        ...ws.offboardings.filter((o) => inMonth(o.completedAt)).map((o) => `${ws.people.find((p) => p.id === o.personId)?.name ?? 'Someone'} finished offboarding.`),
      ];
      const list = (items: string[], empty: string): Block => (items.length ? { type: 'list', items } : { type: 'text', text: empty });
      // What was put right is only kept for 90 days, so an older month couldn't be counted fairly.
      const watched = `${month}-01` >= addDays(today, -90) ? ws.websites.filter((w) => w.createdAt.slice(0, 7) <= month) : [];
      const sites = watched.map((w) => {
        const mine = ws.problems.filter((p) => p.websiteId === w.id);
        return [w.host, ...[mine.filter((p) => inMonth(p.firstSeenAt)), mine.filter((p) => inMonth(p.fixedAt)), mine.filter(needsDoing)].map((l) => String(l.length))];
      });
      return {
        ...head, subject: `${ws.business.name}, ${formatMonth(month)}`,
        summary: `${plural(done.length, 'task')} completed, ${plural(open.length, 'task')} still open.`,
        sections: [
          { title: 'What changed', blocks: [list(changed, 'Nothing changed in the register this month.')] },
          { title: 'What was put right', blocks: [list(names(done), 'No tasks were completed this month.')] },
          ...(sites.length ? [{ title: 'Your websites', intro: 'What we saw from outside. Only the things we look for, on the days we looked.', blocks: [table([['Website', 40], ['Found this month', 20], ['Gone this month', 20], ['Still to put right', 20]], sites, '')] }] : []),
          { title: 'New this month', blocks: [list(names(fresh), 'No new tasks appeared this month.')] },
          { title: 'Still unresolved from before', blocks: [list(names(older), 'Nothing is carried over from earlier months.')] },
          ...(dismissed.length ? [{ title: 'Set aside as not needed', blocks: [list(dismissed.map((t) => `${t.title}${t.closedNote ? `: ${t.closedNote}` : ''}`), '')] }] : []),
          ...(ws.findings.length ? [{ title: 'Review findings', blocks: [table([['Finding', 52], ['Severity', 18], ['Status', 30]], ws.findings.map((f) => [f.title, SEVERITIES[f.severity], FINDING_STATUS[f.status]]), '')] }] : []),
          { title: 'Needs independent confirmation', blocks: [list(stated.map((a) => `${a.name}: what is recorded has not been backed up with evidence.`), ws.assets.length ? 'Every account has supporting evidence or confirmation.' : 'No accounts recorded yet.')] },
          { title: 'What could not be assessed', blocks: [{ type: 'list', items: [
            ws.requests.some((r) => r.kind === 'review' && r.status === 'delivered') ? 'Anything outside the agreed scope of your application review.' : 'Whether your application is secure. That needs a technical review.',
            ...(unanswered ? [`${plural(unanswered, 'recovery question')} you have not answered yet.`] : []),
            `Whether anyone has tried to break in. ${ws.websites.length ? 'We only look at your websites from outside, so we cannot see who else has been there.' : 'We do not monitor your systems, so we cannot tell you that.'}`,
          ] }] },
        ],
      };
    }
  }
}
