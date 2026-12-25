import { existsSync } from 'node:fs';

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
  /**
   * How many looks the daily watch takes each minute. A website needs seven a day, so one a minute is enough for about
   * 200 websites. Cloudflare's free plan has no room for more than one. On the paid plan, 10 is comfortable.
   */
  watchLooks: number;
};

/** The copy your customers use. */
const live: Settings = {
  address: 'https://founder-security.example',
  databaseId: '',
  emailFrom: '',
  assistantModel: '',
  watchLooks: 1,
};

/**
 * The private test copy, for trying a change before customers see it. Where it is stays out of this public file:
 * that's kept in .env.staging, which Git ignores. The README says what goes in it.
 */
function staging(): Settings {
  if (existsSync('.env.staging')) process.loadEnvFile('.env.staging');
  return {
    address: process.env.STAGING_ADDRESS ?? '',
    databaseId: process.env.STAGING_DATABASE_ID ?? '',
    // Resend's own test address needs no domain, and only delivers to whoever owns the Resend account.
    emailFrom: 'Founder Security <onboarding@resend.dev>',
    assistantModel: '',
    watchLooks: 1,
  };
}

export const settingsFor = (mode: string): Settings => (mode === 'staging' ? staging() : live);
