import { bindings } from 'cf/config';
import { existsSync, readFileSync } from 'node:fs';

const OPTIONAL = ['RESEND_API_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'ANTHROPIC_API_KEY', 'STAFF_EMAILS', 'HIBP_API_KEY', 'CERTSPOTTER_API_KEY', 'OUTSIDE'];

/**
 * The development server only hands over secrets that have been declared, and a
 * declared secret is a required one. So the optional ones are declared only on
 * your own machine, and only when .dev.vars has a value for them. A deployed
 * Worker doesn't need this: whatever has been set there is simply there. The
 * browser tests have a file of their own, and the quick tests take nothing from
 * here, so neither of them ever uses your keys.
 *
 * Their types are in src/worker/env.ts, which is why this gives back none.
 */
export function localSecrets(mode: string): object {
  if (mode === 'test') return {};
  const path = [`.dev.vars.${mode}`, '.dev.vars'].find((p) => existsSync(p));
  const file = path ? readFileSync(path, 'utf8') : '';
  return Object.fromEntries(OPTIONAL.filter((name) => new RegExp(`^\\s*${name}\\s*=\\s*\\S`, 'm').test(file)).map((name) => [name, bindings.secret()]));
}
