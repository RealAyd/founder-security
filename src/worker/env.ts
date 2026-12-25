/**
 * Secrets the product can run without. Each one switches a feature on.
 * They are not declared in cloudflare.config.ts because declared secrets are required.
 */
export type AppEnv = Env & {
  RESEND_API_KEY?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  ANTHROPIC_API_KEY?: string;
  STAFF_EMAILS?: string;
  /** Have I Been Pwned: which companies that were hacked had somebody's email address. */
  HIBP_API_KEY?: string;
  /** Cert Spotter: the public list of certificates, which is how we find a domain's other addresses. Works without one, a few times an hour. */
  CERTSPOTTER_API_KEY?: string;
  /** Only read on a developer's own computer: a pretend internet for the website check to look at. */
  OUTSIDE?: string;
};

export const isLocal = (env: AppEnv) => env.APP_ENV === 'development';
/** The private copy, for trying a change before customers see it. Only people with its code get past src/worker/lib/door.ts. */
export const isTestCopy = (env: AppEnv) => env.APP_ENV === 'staging';
export const features = (env: AppEnv) => ({
  cards: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET),
  assistant: Boolean(env.ANTHROPIC_API_KEY && env.ASSISTANT_MODEL),
  leaks: Boolean(env.HIBP_API_KEY),
});
