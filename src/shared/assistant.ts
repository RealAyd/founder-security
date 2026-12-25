import { AREAS, standing } from './assessment/types.ts';
import { findQuestion, question } from './assessment/questions.ts';
import { CATEGORIES } from './catalogue/categories.ts';
import { serviceById } from './catalogue/services.ts';
import { daysBetween, formatMonth, listOf, plural } from './dates.ts';
import { CREDENTIAL_ACTIONS, CREDENTIAL_KINDS, PERSON_KINDS, SEVERITIES, type Asset, type Workspace } from './model.ts';
import { READINESS, scenarioStates } from './recovery.ts';
import { HIGH, LEVELS, levelOf } from './levels.ts';
import { areaStates, credentialDone, isOpen, openTasks, reviewsDue, reviewState, stagesFor, unknowns } from './tasks.ts';
import { needsDoing } from './watch/types.ts';

/**
 * Part one: answers worked out from the register, with no AI involved.
 * These are always available, always the same for the same facts, and cost nothing.
 */
export const INTENTS = [
  { id: 'control', ask: 'Do I control all my business accounts?' },
  { id: 'today', ask: 'What should I prioritise today?' },
  { id: 'two-step', ask: 'Which accounts still need two-step sign-in?' },
  { id: 'developer-leaves', ask: 'What happens if my developer leaves?' },
  { id: 'before-release', ask: 'What should I do before releasing my application?' },
  { id: 'handover', ask: 'How do I securely hand my application to another developer?' },
  { id: 'month', ask: 'What did we resolve this month?' },
  { id: 'unreviewed', ask: 'Which parts of my business haven’t been reviewed?' },
] as const;
export type IntentId = (typeof INTENTS)[number]['id'];

export type AssistantAnswer = { text: string[]; items: string[]; checks?: { text: string; done: boolean }[]; taskIds: string[]; links: { label: string; to: string }[] };

export function answerIntent(id: IntentId, ws: Workspace, today: string): AssistantAnswer {
  const open = openTasks(ws);
  const pick = (match: (key: string) => boolean, n = 5) => open.filter((t) => match(t.ruleKey ?? '')).slice(0, n).map((t) => t.id);
  const names = (list: Asset[]) => list.map((a) => a.name);
  const empty = !ws.assets.length;
  const addAccounts = { label: 'Add your accounts', to: '/app/accounts' };

  switch (id) {
    case 'control': {
      if (empty) return { text: ['I can’t tell yet, because no accounts are in your register. Add the services you use and I can answer this properly.'], items: [], taskIds: pick((k) => k.startsWith('fact:') && /control|access|name/.test(k)), links: [addAccounts] };
      const outside = ws.assets.filter((a) => a.owner === 'other');
      const unclear = ws.assets.filter((a) => a.owner === 'unknown');
      const personal = ws.assets.filter((a) => a.owner === 'founder');
      const missing = (['domain', 'hosting', 'code', 'database', 'payments', 'email'] as const).filter((c) => !ws.assets.some((a) => a.category === c || (a.category === 'builder' && (c === 'hosting' || c === 'code'))));
      return {
        text: [
          outside.length ? `No. ${listOf(names(outside))} ${outside.length === 1 ? 'is' : 'are'} held by someone else.` : unclear.length ? 'Not certain yet. Some accounts have no confirmed owner.' : 'Every account in your register is recorded as belonging to the business or a founder.',
          ...(unclear.length ? [`Nobody has confirmed who holds ${listOf(names(unclear))}.`] : []),
          ...(personal.length ? [`${listOf(names(personal))} ${personal.length === 1 ? 'is' : 'are'} in a founder’s personal name. That works for now, but moving essential accounts into the business protects you both.`] : []),
          ...(missing.length ? [`Your register has nothing for: ${listOf(missing.map((c) => CATEGORIES[c].label.toLowerCase()))}. If you use one, add it so I can include it.`] : []),
          'This is what your team has recorded. I can’t check it with the providers.',
        ],
        items: [], taskIds: pick((k) => k.endsWith(':owner') || k.endsWith(':confirm')), links: [{ label: 'Open the register', to: '/app/accounts' }, { label: 'Ownership register report', to: '/app/reports/ownership' }],
      };
    }
    case 'today': {
      const urgent = open.filter((t) => t.priority >= HIGH);
      if (!open.length) return { text: ['There is nothing open on your action plan. If you haven’t added all your accounts yet, that is the best use of today.'], items: [], taskIds: [], links: [addAccounts] };
      return { text: [urgent.length ? `Start with ${urgent.length === 1 ? 'this' : 'these'}. ${urgent.length === 1 ? 'It could' : 'They could'} cost you access, money or customer data.` : 'Nothing is urgent or high. These would help most.'], items: [], taskIds: open.slice(0, 3).map((t) => t.id), links: [{ label: 'See the whole plan', to: '/app/plan' }] };
    }
    case 'two-step': {
      const off = ws.assets.filter((a) => a.twoStep === 'off');
      const unknown = ws.assets.filter((a) => a.twoStep === 'unknown');
      if (empty) return { text: ['No accounts are in your register yet, so I can’t list them.'], items: [], taskIds: pick((k) => k.startsWith('fact:mfa')), links: [addAccounts] };
      return {
        text: [
          off.length ? `Two-step sign-in is off for ${listOf(names(off))}.` : 'No account is recorded as having two-step sign-in off.',
          ...(unknown.length ? [`You haven’t recorded it for ${listOf(names(unknown))}, so check those too.`] : []),
          ...(off.some((a) => serviceById(a.serviceId)?.passkey) ? [`${listOf(names(off.filter((a) => serviceById(a.serviceId)?.passkey)))} ${off.filter((a) => serviceById(a.serviceId)?.passkey).length === 1 ? 'supports' : 'support'} passkeys, which are the strongest option.`] : []),
        ],
        items: [], taskIds: pick((k) => k.endsWith(':two-step') || k.startsWith('fact:mfa')), links: [{ label: 'Open account protection', to: '/app/protection' }],
      };
    }
    case 'developer-leaves': {
      const devs = ws.people.filter((p) => (p.kind === 'developer' || p.kind === 'agency' || p.kind === 'cofounder') && p.status !== 'left');
      const scenario = scenarioStates(ws, today).find((s) => s.id === 'cofounder')!;
      const holds = ws.assets.filter((a) => a.owner === 'other' && devs.some((d) => d.id === a.ownerPersonId));
      const gaps = scenario.items.filter((i) => i.state !== 'ready' && i.state !== 'unanswered');
      return {
        text: [
          holds.length ? `You would have a problem with ${listOf(names(holds))}, because ${holds.length === 1 ? 'it is' : 'they are'} held by someone who could leave.` : devs.length ? 'Nobody who could leave is recorded as holding one of your accounts.' : 'You haven’t recorded any developers or co-founders, so I’m going by your answers alone.',
          ...devs.map((d) => `${d.name} can reach ${plural(ws.access.filter((a) => a.personId === d.id && a.status === 'active').length, 'service')}.`),
          gaps.length ? 'These would make it harder to carry on:' : 'From what you have told us, you could carry on.',
        ],
        items: gaps.map((g) => question(g.id).gap.title), taskIds: [], links: [{ label: 'People and access', to: '/app/people' }, { label: 'Recovery and continuity', to: '/app/recovery' }],
      };
    }
    case 'before-release': {
      const list = ['data-isolation', 'keys-in-code', 'separate-testing', 'backups', 'know-your-data', 'review-before-release'] as const;
      const status = (qid: (typeof list)[number]) => ws.facts[qid]?.answer === question(qid).good;
      return {
        text: ['Before real customers use it, make sure all of these are true. A tick means you have told us it is done.'],
        items: [], checks: list.map((q) => ({ text: status(q) ? question(q).ok : question(q).gap.title, done: status(q) })),
        taskIds: [], links: [{ label: 'Take the Launch Readiness Check', to: '/check/launch-readiness' }, { label: 'Request a professional review', to: '/app/help' }],
      };
    }
    case 'handover':
      return {
        text: ['Get everything into accounts you own first, then give the new developer their own access, then remove the old one. In that order you are never locked out.'],
        items: ['Move code, hosting and database into accounts the business controls.', 'Ask the outgoing developer to write down how to run, change and release the application.', 'Give the new developer their own sign-ins, with an end date.', 'Have them release one small change without help.', 'Run the offboarding checklist for the outgoing developer, and replace every shared key.'],
        taskIds: pick((k) => k.startsWith('offboarding:') || k.endsWith(':leaving')), links: [{ label: 'Technical handover checklist', to: '/app/reports/handover' }, { label: 'People and access', to: '/app/people' }],
      };
    case 'month': {
      const month = today.slice(0, 7);
      const done = ws.tasks.filter((t) => t.status === 'done' && t.closedAt?.startsWith(month));
      return { text: [done.length ? `${plural(done.length, 'task')} completed in ${formatMonth(month)}, with ${open.length} still open.` : `No tasks have been completed yet in ${formatMonth(month)}. ${plural(open.length, 'task')} ${open.length === 1 ? 'is' : 'are'} open.`], items: done.slice(0, 12).map((t) => t.title), taskIds: [], links: [{ label: 'Monthly progress report', to: '/app/reports/progress' }] };
    }
    case 'unreviewed': {
      const areas = areaStates(ws, today).filter((a) => a.status === 'not_asked' || a.status === 'unverified');
      const people = reviewsDue(ws, today);
      const unchecked = ws.assets.filter((a) => unknowns(a).length);
      const unanswered = scenarioStates(ws, today).flatMap((s) => s.items).filter((i) => i.state === 'unanswered').length;
      const items = [
        ...areas.map((a) => `${AREAS[a.area].label}: ${a.status === 'unverified' ? 'not independently reviewed' : 'nothing recorded yet'}`),
        ...(unchecked.length ? [`Accounts with missing details: ${listOf(names(unchecked))}`] : []),
        ...(people.length ? [`Access reviews due for ${listOf(people.map((p) => p.name))}`] : []),
        ...(unanswered ? [`${plural(unanswered, 'recovery question')} without an answer`] : []),
      ];
      return { text: [items.length ? 'These have not been reviewed:' : 'Everything you have recorded has been reviewed recently.'], items, taskIds: [], links: [{ label: 'Recovery and continuity', to: '/app/recovery' }, { label: 'Access reviews', to: '/app/people/reviews' }] };
    }
  }
}

/**
 * Part two: the only information an AI model may receive about a business.
 *
 * Built from an allow-list of fixed wording. Names, emails, notes, evidence,
 * links and anything else a person typed are never included. Accounts and people
 * appear as references such as A1 and P2, which the browser turns back into
 * names after the answer arrives, so the model never sees them.
 */
export type AssistantView = { lines: string[]; refs: Record<string, { label: string; to: string }> };

export function assistantView(ws: Workspace, today: string, showServices: boolean): AssistantView {
  const refs: AssistantView['refs'] = {};
  const lines: string[] = [];
  const assetRef = new Map<string, string>();
  const personRef = new Map<string, string>();
  const yes = (b: boolean) => (b ? 'yes' : 'no');
  const c = ws.business.context;

  lines.push(`Business: live with customers ${yes(c.live)}; takes payments ${yes(c.payments)}; has a mobile app ${yes(c.mobile)}; built by ${{ me: 'the founder with AI tools', developer: 'an outside developer', cofounder: 'a technical co-founder', not_built: 'not built yet' }[c.builtBy]}.`);
  for (const s of areaStates(ws, today)) lines.push(`Area ${AREAS[s.area].label}: ${standing(s.status, s.worst).word}; ${s.open} open tasks, ${s.pressing} urgent or high.`);

  ws.assets.slice(0, 60).forEach((a, i) => {
    const ref = `A${i + 1}`;
    assetRef.set(a.id, ref);
    refs[ref] = { label: a.name, to: `/app/accounts/${a.id}` };
    const service = showServices ? serviceById(a.serviceId)?.name : undefined;
    lines.push(`[${ref}] ${service ?? CATEGORIES[a.category].label} account (${CATEGORIES[a.category].label}); importance ${a.criticality}; owner ${{ business: 'business', founder: 'founder personally', other: 'someone else', unknown: 'unknown' }[a.owner]}; two-step sign-in ${a.twoStep}; recovery ${a.recovery}; sign-in kept ${a.storage}.`);
  });
  ws.people.filter((p) => p.status !== 'left').slice(0, 40).forEach((p, i) => {
    const ref = `P${i + 1}`;
    personRef.set(p.id, ref);
    refs[ref] = { label: p.name, to: `/app/people/${p.id}` };
    const reach = ws.access.filter((a) => a.personId === p.id && a.status === 'active').map((a) => assetRef.get(a.assetId)).filter(Boolean);
    lines.push(`[${ref}] ${PERSON_KINDS[p.kind]}; ${p.status}; can reach ${reach.length ? reach.map((r) => `[${r}]`).join(' ') : 'nothing recorded'}; access review ${reviewState(p, ws.access, today)}${p.endsOn ? `; finishes ${daysBetween(today, p.endsOn) < 0 ? 'already past' : `in ${daysBetween(today, p.endsOn)} days`}` : ''}.`);
  });
  ws.credentials.slice(0, 40).forEach((k, i) => {
    const ref = `C${i + 1}`;
    refs[ref] = { label: k.label, to: `/app/credentials/${k.id}` };
    const done = stagesFor(k).filter((s) => k.stages[s]).length;
    lines.push(`[${ref}] credential of type ${CREDENTIAL_KINDS[k.kind]}; recommended: ${CREDENTIAL_ACTIONS[k.action].label}; progress ${credentialDone(k) ? 'finished' : `${done} of ${stagesFor(k).length} stages`}; duplicate ${yes(k.duplicate)}${k.assetId && assetRef.has(k.assetId) ? `; for [${assetRef.get(k.assetId)}]` : ''}.`);
  });
  ws.findings.filter((f) => f.publishedAt).slice(0, 30).forEach((f, i) => {
    const ref = `F${i + 1}`;
    refs[ref] = { label: f.title, to: `/app/help/findings/${f.id}` };
    lines.push(`[${ref}] review finding; severity ${SEVERITIES[f.severity]}; status ${f.status}.`);
  });
  // How many, and nothing about what they are. A weakness in a website is no use to anybody who doesn't know whose it is, but it's still theirs to tell.
  if (ws.websites.length) lines.push(`Websites our checker looks at from outside: ${ws.websites.length}. Things it saw that nobody has dealt with yet: ${ws.problems.filter(needsDoing).length}.`);
  openTasks(ws).slice(0, 25).forEach((t, i) => {
    const ref = `T${i + 1}`;
    refs[ref] = { label: t.title, to: t.link ?? `/app/plan?task=${t.id}` };
    lines.push(`[${ref}] open task: ${describeTask(t.ruleKey, t.assetId && assetRef.get(t.assetId), t.personId && personRef.get(t.personId))}; ${LEVELS[levelOf(t.priority)].toLowerCase()}.`);
  });
  for (const s of scenarioStates(ws, today)) lines.push(`Recovery scenario "${s.title}": ${s.items.map((i) => `${question(i.id).gap.title}: ${READINESS[i.state].toLowerCase()}`).join('; ')}.`);
  const month = today.slice(0, 7);
  lines.push(`Completed this month: ${ws.tasks.filter((t) => t.status === 'done' && t.closedAt?.startsWith(month)).length} tasks.`);
  return { lines, refs };
}

function describeTask(key: string | null, asset?: string | null, person?: string | null): string {
  const on = asset ? ` for [${asset}]` : '';
  const who = person ? ` [${person}]` : '';
  const [group, id, rule] = (key ?? '').split(':');
  if (group === 'fact') return findQuestion(id!)?.gap.title ?? 'a general task';
  if (group === 'asset') return `${{ owner: 'move into business control', 'two-step': 'turn on two-step sign-in', storage: 'move the password into a password manager', recovery: 'set up account recovery', confirm: 'confirm missing details', renewal: 'renew before it lapses', hacked: 'act on a reported break-in at the provider' }[rule!] ?? 'a task'}${on}`;
  if (group === 'person') return `${rule === 'leaving' ? 'plan the departure of' : 'review the access of'}${who}`;
  if (group === 'access') return `remove expired access of${who}${on}`;
  if (group === 'offboarding') return `finish offboarding${who}`;
  if (group === 'credential') return `deal with a credential${on}`;
  if (group === 'backup') return rule === 'restore' ? 'test restoring a backup' : 'check a backup is running';
  if (group === 'finding') return 'act on a review finding';
  if (group === 'request') return 'read and approve a quote';
  if (group === 'problem') return 'put right something our checker saw on one of their websites';
  return 'a task the team wrote themselves (wording withheld)';
}

/** Reference tokens the browser may turn into names, for example [T3]. */
export const REF_PATTERN = /\[([ACFPT]\d{1,2})\]/g;

/** A reply is plain text. This finds its paragraphs and lists, and nothing in it can become a button or a web link. */
export type Passage = { list: 'numbered' | 'dashed' | null; start: number; lines: string[] };
export function readReply(text: string): Passage[] {
  const out: Passage[] = [];
  let gap = true;
  // While a reply is still arriving it can stop halfway through a reference, which would look like a mistake.
  for (const raw of text.replace(/\[[ACFPT]?\d{0,2}$/, '').replaceAll('**', '').split('\n')) {
    const line = raw.trim();
    if (!line) { gap = true; continue; }
    const numbered = /^(\d+)[.)]\s+(.+)/.exec(line);
    const dashed = /^[-*•]\s+(.+)/.exec(line);
    const list = numbered ? 'numbered' : dashed ? 'dashed' : null;
    const words = numbered?.[2] ?? dashed?.[1] ?? line;
    const last = out.at(-1);
    if (list && last?.list === list) last.lines.push(words);
    else if (!list && last && !gap) last.lines.push(`${last.lines.pop()} ${words}`);
    else out.push({ list, start: Number(numbered?.[1] ?? 1), lines: [words] });
    gap = false;
  }
  return out;
}
export { isOpen };
