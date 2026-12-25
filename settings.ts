/**
 * Where each copy of the service runs. Fill these in before the first deploy:
 * `npm run launch-check` says what's missing, and the README explains each one.
 *
 * Nothing here is secret, because this file is public with the rest of the code.
 * Keys never go in it. Give them to Cloudflare with `npx cf workers secrets update`.
 */
type Settings = {
  /** The address people type, such as https://yourdomain.com, with no slash at the end. The domain has to be in your Cloudflare account. */
  address: string;
  /** The id Cloudflare gave the database when you made it. */
  databaseId: string;
  /** Who emails come from, such as "Founder Security <hello@yourdomain.com>". Nobody can sign in without email. */
  emailFrom: string;
  /** Which Claude model answers typed questions. Left empty, the assistant keeps to its built-in answers. */
  assistantModel: string;
};

/** The copy your customers use. */
const live: Settings = {
  address: 'https://founder-security.example',
  databaseId: '',
  emailFrom: '',
  assistantModel: '',
};

/** A private copy, for trying a change before customers see it. It needs its own address and its own database. */
const staging: Settings = {
  address: '',
  databaseId: '',
  emailFrom: '',
  assistantModel: '',
};

export const settingsFor = (mode: string): Settings => (mode === 'staging' ? staging : live);
