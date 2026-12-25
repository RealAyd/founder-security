/**
 * What still has to be decided by you before this can go live. `npm run deploy`
 * runs it first, and stops while anything under "Before you deploy" is open.
 * The private test copy needs only an address and a database.
 */
import { settingsFor } from '../settings.ts';
import { brand, team } from '../src/shared/brand.ts';

const { legal, email, founderName, independentReview } = brand;
const staging = process.argv[2] === 'staging';
const { address, databaseId, emailFrom, assistantModel } = settingsFor(staging ? 'staging' : 'production');
const place = `${staging ? 'staging' : 'live'} in settings.ts`;
const noAddress = !/^https:\/\/[a-z0-9.-]+$/.test(address) || address.endsWith('.example');

/** What the code can't work without. */
const setUp = staging ? [
  [noAddress, 'Add the test copy’s address to .env.staging: STAGING_ADDRESS=https://founder-security-staging.YOUR-NAME.workers.dev. Cloudflare shows YOUR-NAME under Workers & Pages.'],
  [!databaseId, 'Make its database with: npx cf d1 create --name founder-security-staging --jurisdiction eu. Then add the uuid it shows to .env.staging: STAGING_DATABASE_ID=…'],
] : [
  [noAddress, `Choose the web address and add it: address under ${place}.`],
  [!databaseId, `Make the database and add its id: databaseId under ${place}.`],
  [!emailFrom, `Add the address your emails come from: emailFrom under ${place}. Nobody can sign in without email.`],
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
  [!assistantModel, `No Claude model is chosen, so the assistant only gives its built-in answers. To change that, fill in assistantModel under ${place} and set ANTHROPIC_API_KEY.`],
];

const show = (title, list) => { if (list.length) console.log(`\n${title}\n${list.map(([, words]) => `  - ${words}`).join('\n')}`); };
const asked = staging ? setUp : [...setUp, ...live];
const open = asked.filter(([problem]) => problem);
show('Before you deploy', open);
show('Worth knowing', later.filter(([yes]) => yes));
console.log(open.length ? `\nNot ready: ${open.length} of ${asked.length} still to do. The README explains each one.` : '\nReady to deploy.');
process.exit(open.length ? 1 : 0);
