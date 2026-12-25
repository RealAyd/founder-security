/**
 * What still has to be decided by you before this can go live. `npm run deploy`
 * runs it first, and stops while anything under "Before you deploy" is open.
 * A private staging copy needs only the first three.
 */
import { ADDRESS } from './address.ts';

const { brand, team } = await import('../src/shared/brand.ts');
const { legal, email, founderName, independentReview } = brand;
const { APP_ORIGIN, EMAIL_FROM, D1_DATABASE_ID, ASSISTANT_MODEL } = process.env;
const staging = process.argv[2] === 'staging';
const address = APP_ORIGIN ?? (staging ? '' : ADDRESS);

/** What the code can't work without. */
const setUp = [
  [!address.startsWith('https://') || address.endsWith('.example'), staging ? 'Set APP_ORIGIN to the staging copy’s own address, such as https://founder-security-staging.yourname.workers.dev.' : 'Choose the web address, and put it in scripts/address.ts.'],
  [!D1_DATABASE_ID, 'Make the database, and set D1_DATABASE_ID to its id.'],
  [!EMAIL_FROM, 'Set EMAIL_FROM to the address your emails come from, such as "Founder Security <hello@yourdomain>". Nobody can sign in without email.'],
];
/** What the law asks for, or the site promises. Nobody can fill these in for you. */
const live = [
  [!founderName, 'Add the founder’s name: founderName in src/shared/brand.ts.'],
  [!legal.company || !legal.number || !legal.address, 'Add the company’s name, number and registered address: legal in src/shared/brand.ts. In the UK a company’s website has to show them.'],
  [!legal.icoRegistration, 'Register with the ICO and add the number: icoRegistration in src/shared/brand.ts.'],
  [!email.contact || !email.security, 'Add a contact address and a security address: email in src/shared/brand.ts.'],
  [!legal.approvedOn, 'Have a solicitor approve the privacy notice and the terms, then add the date: approvedOn in src/shared/brand.ts. Both pages say “draft” until you do.'],
  [!independentReview, 'Have the service tested by an independent security professional, then say who and when: independentReview in src/shared/brand.ts. That’s your own rule for releasing it.'],
];
/** The site is honest about these, so it can run without them. */
const later = [
  [!team.length, 'Nobody is on the team page, so application reviews can’t be sold yet. Add people in src/shared/brand.ts, with links to their qualifications.'],
  [!ASSISTANT_MODEL, 'ASSISTANT_MODEL is empty, so the assistant only gives its built-in answers.'],
];

const show = (title, list) => { if (list.length) console.log(`\n${title}\n${list.map(([, words]) => `  - ${words}`).join('\n')}`); };
const asked = staging ? setUp : [...setUp, ...live];
const open = asked.filter(([problem]) => problem);
show('Before you deploy', open);
show('Worth knowing', later.filter(([yes]) => yes));
console.log(open.length ? `\nNot ready: ${open.length} of ${asked.length} still to do. The README explains each one.` : '\nReady to deploy.');
process.exit(open.length ? 1 : 0);
