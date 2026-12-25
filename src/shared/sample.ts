import type { Answers } from './assessment/engine.ts';
import type { Context } from './assessment/types.ts';
import type { Asset, Finding, Person, Task, Workspace } from './model.ts';
import { deriveTasks } from './tasks.ts';

/**
 * A made-up business used for the sample report and in tests.
 * Every name and detail here is fictional.
 */
export const SAMPLE_DAY = '2026-12-01';
const id = (prefix: string, n: number) => `${prefix}_${String(n).padStart(20, '0')}`;

const context: Context = { builtBy: 'developer', people: ['cofounder', 'developer'], live: true, payments: true, mobile: false };
const answers: Answers = {
  'pasted-into-ai': 'yes', 'shared-in-chat': 'yes', 'api-inventory': 'no', 'phone-loss': 'no', 'email-recovery': 'yes', 'laptop-protected': 'yes',
  'code-offsite': 'yes', 'separate-testing': 'no', 'review-before-release': 'no', 'know-your-data': 'yes', 'cofounder-leaves': 'unsure',
  'recovery-plan': 'no', 'second-person': 'yes', 'release-alone': 'no', 'payments-emergency': 'yes', 'domain-recovery-contact': 'yes',
};

const asset = (n: number, a: Partial<Asset> & Pick<Asset, 'name' | 'category'>): Asset => ({
  id: id('ast', n), serviceId: null, projectId: id('prj', 1), owner: 'business', ownerPersonId: null, responsiblePersonId: null, recoveryContact: '', twoStep: 'on', recovery: 'ready',
  storage: 'vault', criticality: 'essential', renewsOn: null, notes: '', verification: 'stated', reviewedAt: null, hacked: null, createdAt: '2026-11-03T09:00:00.000Z', ...a,
});
const person = (n: number, p: Partial<Person> & Pick<Person, 'name' | 'kind'>): Person => ({ id: id('per', n), email: '', endsOn: null, notes: '', status: 'active', reviewedAt: null, ...p });

const finding: Finding = {
  id: id('fnd', 1), requestId: id('req', 1), projectId: id('prj', 1),
  title: 'A customer can open another customer’s booking by changing the number in the address',
  service: 'Larkrise Bookings web application',
  description: 'The booking page checks that somebody is signed in. It does not check that the booking belongs to them.',
  evidence: 'Signed in as test customer A, we opened /bookings/1042, which belongs to test customer B, and saw their name, phone number and notes. Both accounts were created for this review. No real customer records were opened.',
  impact: 'Any customer could read other customers’ contact details. This would be a personal data breach.',
  recommendation: 'Check on the server that each booking belongs to the signed-in customer before returning it, and add the same rule to the database. Add an automatic test that tries it.',
  effort: 'Usually an hour or two, plus testing',
  severity: 'high', status: 'verified_test', assigneeId: null,
  verification: 'Re-tested on 26 November 2026 in the test environment. Customer A now sees “not found” for customer B’s bookings. Release to customers is still to be confirmed.',
  limitations: 'We tested bookings, invoices and profile pages. The administration area was outside the agreed scope.',
  publishedAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-26T15:00:00.000Z',
};

export function sampleWorkspace(): Workspace {
  const ws: Workspace = {
    business: { id: id('biz', 1), name: 'Larkrise Bookings (a fictional business)', plan: 'essentials', context, assistantServices: false, createdAt: '2026-11-03T09:00:00.000Z' },
    me: { userId: id('usr', 1), role: 'owner' },
    members: [{ userId: id('usr', 1), name: 'Sam Example', email: 'sam@larkrise.example', role: 'owner', personId: id('per', 1), joinedAt: '2026-11-03T09:00:00.000Z' }],
    invites: [],
    projects: [{ id: id('prj', 1), name: 'Larkrise Bookings', kind: 'saas', url: 'https://larkrise.example', description: 'Online booking for dog groomers.' }],
    people: [
      person(1, { name: 'Sam Example', kind: 'founder' }),
      person(2, { name: 'Noor Example', kind: 'cofounder', reviewedAt: '2026-11-10T09:00:00.000Z' }),
      person(3, { name: 'Alex Example', kind: 'developer', reviewedAt: '2026-08-20T09:00:00.000Z' }),
    ],
    assets: [
      asset(1, { serviceId: 'google-workspace', name: 'Google Workspace', category: 'email', verification: 'evidenced', reviewedAt: '2026-11-10T09:00:00.000Z', recoveryContact: 'Noor Example' }),
      asset(2, { serviceId: 'namecheap', name: 'larkrise.example domain', category: 'domain', twoStep: 'off', renewsOn: '2026-12-19', recoveryContact: 'Sam Example' }),
      asset(3, { serviceId: 'vercel', name: 'Vercel hosting', category: 'hosting', owner: 'other', ownerPersonId: id('per', 3), twoStep: 'unknown', recovery: 'unknown', storage: 'unknown' }),
      asset(4, { serviceId: 'github', name: 'GitHub', category: 'code', verification: 'confirmed', recoveryContact: 'Noor Example' }),
      asset(5, { serviceId: 'supabase', name: 'Supabase database', category: 'database', storage: 'elsewhere', recovery: 'not_ready' }),
      asset(6, { serviceId: 'stripe', name: 'Stripe', category: 'payments', verification: 'evidenced', recoveryContact: 'Sam Example' }),
    ],
    access: [
      { id: id('acc', 1), personId: id('per', 2), assetId: id('ast', 4), level: 'admin', endsOn: null, status: 'active', reviewedAt: '2026-11-10T09:00:00.000Z' },
      { id: id('acc', 2), personId: id('per', 3), assetId: id('ast', 4), level: 'admin', endsOn: null, status: 'active', reviewedAt: null },
      { id: id('acc', 3), personId: id('per', 3), assetId: id('ast', 5), level: 'admin', endsOn: '2026-11-15', status: 'active', reviewedAt: null },
    ],
    facts: Object.fromEntries(Object.entries(answers).map(([k, answer]) => [k, { answer, note: '', confirmedAt: '2026-11-03T09:00:00.000Z' }])),
    credentials: [
      { id: id('crd', 1), label: 'the Supabase secret key', kind: 'api_key', action: 'replace', assetId: id('ast', 5), seenIn: ['chat', 'ai'], duplicate: true, notes: '', stages: {}, createdAt: '2026-11-04T09:00:00.000Z' },
    ],
    evidence: [],
    backups: [{ id: id('bkp', 1), what: 'Supabase database', assetId: id('ast', 5), where: 'Weekly export to Google Drive', lastBackupOn: '2026-11-29', lastRestoreOn: null, everyDays: 180, notes: '' }],
    contacts: [{ id: id('con', 1), name: 'Noor Example', purpose: 'Anything technical, or if Sam cannot be reached', reach: '01632 960 114' }],
    tasks: [], offboardings: [],
    decisions: [{ id: id('dec', 1), personId: id('per', 2), assetId: id('ast', 4), decision: 'keep', note: 'Leads development', by: 'Sam Example', at: '2026-11-10T09:00:00.000Z' }],
    approvals: [],
    findings: [finding],
    requests: [{ id: id('req', 1), kind: 'review', projectId: id('prj', 1), scopes: ['signin', 'permissions', 'database'], details: '', timing: '', status: 'active', scopeText: '', reviewer: '', quotePence: 49900, authorisedAt: '2026-11-12T09:00:00.000Z', paidAt: '2026-11-12T09:00:00.000Z', createdAt: '2026-11-08T09:00:00.000Z', messages: [] }],
    websites: [], problems: [],
  };
  ws.tasks = deriveTasks(ws, SAMPLE_DAY).map((d, i): Task => ({
    ...d, id: id('tsk', i + 1), ruleKey: d.key, kind: 'rule', status: 'open', assigneeId: null, createdAt: '2026-11-03T09:00:00.000Z', closedAt: null, closedBy: null, closedNote: '',
  }));
  return ws;
}
