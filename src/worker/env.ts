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
};

export const isLocal = (env: AppEnv) => env.APP_ENV === 'development';
export const features = (env: AppEnv) => ({
  cards: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET),
  assistant: Boolean(env.ANTHROPIC_API_KEY && env.ASSISTANT_MODEL),
});
export type Features = ReturnType<typeof features>;
