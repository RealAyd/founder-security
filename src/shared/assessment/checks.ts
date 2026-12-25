import type { QuestionId } from './questions.ts';

export type CheckId = 'business-security' | 'developer-departure' | 'digital-ownership' | 'launch-readiness' | 'credential-hygiene';

export type Check = {
  id: CheckId;
  path: string;
  name: string;
  /** The question a founder is actually asking when they arrive. */
  question: string;
  intro: string;
  /** For search results and link previews. */
  description: string;
  /** What the visitor will know at the end. */
  learn: string[];
  minutes: string;
  questions: QuestionId[];
};

export const CHECKS: Check[] = [
  {
    id: 'business-security',
    path: '/check',
    name: 'Business Security Check',
    question: 'How exposed is my business?',
    intro: 'Answer yes, no or not sure. You’ll see where you stand, area by area, and the three things to fix first.',
    description: 'A free check for founders who build with AI. Find out who controls your accounts, code and data, and get a personal action plan in under three minutes.',
    learn: ['Whether you control your domain, hosting, code and data', 'Which passwords and keys need replacing', 'What would happen if a developer or co-founder left'],
    minutes: 'Under 3 minutes',
    questions: [
      'domain-control', 'hosting-control', 'code-control', 'database-access', 'release-alone', 'email-business',
      'password-manager', 'shared-in-chat', 'stored-in-notes', 'pasted-into-ai', 'api-inventory',
      'mfa-email', 'mfa-hosting', 'recovery-setup', 'phone-loss',
      'shared-logins', 'outside-admin', 'remove-access',
      'separate-testing', 'review-before-release', 'know-your-data',
      'backups', 'tested-restore', 'cofounder-leaves', 'recovery-plan', 'second-person',
    ],
  },
  {
    id: 'developer-departure',
    path: '/check/developer-departure',
    name: 'Developer Departure Check',
    question: 'What happens if my developer leaves?',
    intro: 'Find out what you would lose access to, what they would still be able to reach, and what to sort out first.',
    description: 'What happens to your application if your developer leaves? Check your access to code, hosting and data, and get a plan for a safe handover.',
    learn: ['What you could still reach on day one without them', 'What they could still reach after they have gone', 'What to have in writing before anyone leaves'],
    minutes: 'About 2 minutes',
    questions: [
      'code-control', 'hosting-control', 'database-access', 'domain-control', 'release-alone',
      'outside-admin', 'remove-access', 'shared-logins', 'api-inventory', 'backups', 'cofounder-leaves', 'handover-doc',
    ],
  },
  {
    id: 'digital-ownership',
    path: '/check/digital-ownership',
    name: 'Digital Ownership Check',
    question: 'Do I actually control my application?',
    intro: 'Paying for an application and controlling it are different things. Check who really holds each part of yours.',
    description: 'Do you own your app, or does your developer? Check who controls your domain, hosting, source code, database and payment accounts.',
    learn: ['Which parts of your business are in someone else’s name', 'Which of them could stop your business', 'How to move each one across'],
    minutes: 'About 2 minutes',
    questions: [
      'domain-control', 'hosting-control', 'code-control', 'database-access', 'email-business', 'payments-name',
      'stores-name', 'release-alone', 'api-inventory', 'outside-admin', 'domain-recovery-contact',
    ],
  },
  {
    id: 'launch-readiness',
    path: '/check/launch-readiness',
    name: 'Launch Readiness Check',
    question: 'Am I prepared to accept paying customers?',
    intro: 'It works on your screen. Check what needs to be true before you ask strangers for their money and their data.',
    description: 'Built your app with Lovable, Replit, Bolt or Cursor? Check your security, backups and customer data before you accept paying customers.',
    learn: ['Whether customers’ information is kept apart', 'Whether you could recover from a bad day', 'What to have reviewed before you launch'],
    minutes: 'About 2 minutes',
    questions: [
      'data-isolation', 'keys-in-code', 'know-your-data', 'separate-testing', 'review-before-release',
      'backups', 'tested-restore', 'mfa-email', 'mfa-hosting', 'mfa-payments', 'code-control', 'recovery-plan',
    ],
  },
  {
    id: 'credential-hygiene',
    path: '/check/credential-hygiene',
    name: 'Credential Hygiene Check',
    question: 'Have I left important credentials unprotected?',
    intro: 'Passwords and keys end up in chats, notes and AI conversations. Find out which of yours need replacing.',
    description: 'Have you pasted passwords or API keys into chats, notes or AI tools? Check which business credentials need replacing and how to do it safely.',
    learn: ['Which passwords and keys to treat as exposed', 'What to replace, and in what order', 'Where to keep them from now on'],
    minutes: 'About 2 minutes',
    questions: [
      'shared-in-chat', 'stored-in-notes', 'pasted-into-ai', 'keys-in-code', 'password-manager',
      'api-inventory', 'shared-logins', 'mfa-email', 'recovery-setup', 'phone-loss',
    ],
  },
];

export const checkById = (id: string) => CHECKS.find((c) => c.id === id);
export const mainCheck = CHECKS[0]!;

/** The six questions the visitor can answer straight from the key rack on the home page. */
export const RACK_QUESTIONS = {
  domain: 'domain-control',
  hosting: 'hosting-control',
  code: 'code-control',
  database: 'database-access',
  payments: 'payments-name',
  email: 'email-business',
} as const satisfies Record<string, QuestionId>;
