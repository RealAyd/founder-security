/**
 * What each plan includes and costs. This is the only file to change when you
 * test a different price or move a feature between plans.
 */
export const PLANS = {
  free: { label: 'Security Check', assets: 8, people: 2, websites: 1, reports: ['action-plan'] as string[], offboarding: false },
  essentials: { label: 'Founder Essentials', assets: 500, people: 200, websites: 5, reports: ['*'] as string[], offboarding: true },
  secure: { label: 'Founder Secure', assets: 500, people: 200, websites: 5, reports: ['*'] as string[], offboarding: true },
} as const;
export type PlanId = keyof typeof PLANS;
export const PLAN_IDS = Object.keys(PLANS) as [PlanId, ...PlanId[]];

/** The most of anything else one business can record. Far more than a small business needs, and it stops one account filling up the database. */
export const ROOM_FOR = 500;
/** The most businesses one person can own. */
export const BUSINESSES_EACH = 20;

/** Free-text questions a business can ask the assistant each day. The built-in questions have no limit. */
export const ASSISTANT_DAILY: Record<PlanId, number> = { free: 10, essentials: 50, secure: 50 };

export const canUseReport = (plan: PlanId, report: string) => PLANS[plan].reports.includes('*') || PLANS[plan].reports.includes(report);

export type Offer = {
  id: string;
  name: string;
  price: string;
  cadence: string;
  /** Set only for things that can be bought at a fixed price today. */
  pence?: number;
  grants?: PlanId;
  summary: string;
  includes: string[];
  status: 'available' | 'quoted' | 'coming';
};

export const OFFERS = {
  check: {
    id: 'check', name: 'Security Check', price: 'Free', cadence: '', status: 'available',
    summary: 'See where you stand and what to fix first.',
    includes: ['Website check, personal check and five sets of questions, without signing up', 'Your own action plan to download', `${PLANS.free.websites === 1 ? 'One website' : `${PLANS.free.websites} websites`} looked at every day, once you’ve made a free account`, `A register for up to ${PLANS.free.assets} accounts`, 'Step-by-step guidance for two-step sign-in and password managers'],
  },
  essentials: {
    id: 'essentials', name: 'Founder Essentials', price: '£49', cadence: 'one-time payment', pence: 4900, grants: 'essentials', status: 'available',
    summary: 'Know what you own and be ready for a bad day.',
    includes: ['Everything in Security Check', 'Register every account, person and project', `Up to ${PLANS.essentials.websites} websites looked at every day`, 'Developer and co-founder offboarding checklists', 'Access reviews with a history of decisions', 'Recovery planning, emergency document and handover checklist', 'All reports, to download or share'],
  },
  secure: {
    id: 'secure', name: 'Founder Secure', price: '£249', cadence: 'one-time payment', pence: 24900, grants: 'secure', status: 'available',
    summary: 'We go through it with you until it is done.',
    includes: ['Everything in Founder Essentials', 'A guided session to protect your most important accounts', 'Help choosing and setting up a password manager', 'You type every password yourself. We never see one.'],
  },
  review: {
    id: 'review', name: 'Application Review', price: 'From £499', cadence: 'quoted for your application', status: 'quoted',
    summary: 'A person examines your application and tells you what they found.',
    includes: ['An agreed scope, in writing, before anything starts', 'Findings with evidence, impact and what to do', 'A re-check after you have fixed them', 'A clear statement of what was not covered'],
  },
  continuous: {
    id: 'continuous', name: 'Continuous Protection', price: '£29', cadence: 'a month', status: 'coming',
    summary: 'Regular reviews so things do not slip back.',
    includes: ['Monthly progress report', 'Scheduled access and recovery reviews', 'Monitoring of other services you use, as well as your website'],
  },
  agency: {
    id: 'agency', name: 'Agency', price: 'From £199', cadence: 'a month', status: 'coming',
    summary: 'For agencies that look after several clients.',
    includes: ['All your client projects in one place', 'Client-ready reports', 'Clean handovers at the end of a contract'],
  },
} as const satisfies Record<string, Offer>;
export const offer = (id: string): Offer | undefined => (OFFERS as Record<string, Offer>)[id];
