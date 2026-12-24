/** The kinds of account and asset a business can record. */
export const CATEGORIES = {
  domain: { label: 'Domain name', hint: 'Where your web address is registered', essential: true },
  hosting: { label: 'Hosting', hint: 'Where your application runs', essential: true },
  builder: { label: 'App builder', hint: 'The AI tool that holds and publishes your project', essential: true },
  code: { label: 'Source code', hint: 'Where your code is stored', essential: true },
  database: { label: 'Database', hint: 'Where your customers’ information is stored', essential: true },
  payments: { label: 'Payments', hint: 'How you get paid', essential: true },
  email: { label: 'Email and messaging', hint: 'Business email, team chat and the service that sends your emails', essential: true },
  stores: { label: 'App stores', hint: 'Where your mobile app is published', essential: true },
  signin: { label: 'Customer sign-in', hint: 'The service that signs your customers in', essential: false },
  ai: { label: 'AI services', hint: 'AI your application or team relies on', essential: false },
  marketing: { label: 'Marketing', hint: 'Advertising and social accounts', essential: false },
  analytics: { label: 'Analytics', hint: 'Where you see how people use your product', essential: false },
  external: { label: 'Other services', hint: 'Maps, text messages, error tracking and other APIs', essential: false },
  vault: { label: 'Password manager', hint: 'Where your passwords and keys are kept', essential: true },
  documents: { label: 'Company documents', hint: 'Contracts, handover records and shared files', essential: false },
} as const satisfies Record<string, { label: string; hint: string; essential: boolean }>;

export type CategoryId = keyof typeof CATEGORIES;
export const CATEGORY_IDS = Object.keys(CATEGORIES) as [CategoryId, ...CategoryId[]];

/** The six keys every online business has, shown as tags on the rack. */
export const RACK = ['domain', 'hosting', 'code', 'database', 'payments', 'email'] as const satisfies readonly CategoryId[];
