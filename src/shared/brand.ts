/**
 * Everything that names or identifies the business lives here.
 * "Founder Security" is a working name: change it once, here.
 * The public web address is in scripts/address.ts.
 *
 * Fields left empty are shown as "to be confirmed" on the site and are
 * reported by `npm run launch-check`, so nothing is invented on your behalf.
 */
export const brand = {
  name: 'Founder Security',
  founderName: '',
  legal: {
    company: '',
    number: '',
    address: '',
    icoRegistration: '',
    /** The day a solicitor approved the privacy notice and the terms. While empty, both pages say they are drafts. */
    approvedOn: '',
  },
  email: {
    contact: '',
    security: '',
  },
  /** Who independently tested this service, and when. While empty, the site says plainly that it has not been done. */
  independentReview: '',
};

export type TeamMember = { name: string; role: string; background: string; qualifications: { label: string; checkUrl: string }[] };

/**
 * The people who carry out paid reviews. Add only real people, with their
 * agreement, and link each qualification to a page where a customer can check it.
 * While this is empty the site says so and paid reviews cannot be started.
 */
export const team: TeamMember[] = [];
