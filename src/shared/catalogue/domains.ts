/**
 * The web addresses each service belongs to. When a company turns up on the list of those that have been hacked, this
 * is how we know which accounts are with it. Names aren't enough: there's more than one company called Bolt.
 */
export const DOMAINS: Record<string, readonly string[]> = {
  namecheap: ['namecheap.com'], godaddy: ['godaddy.com'], cloudflare: ['cloudflare.com'], squarespace: ['squarespace.com'], ionos: ['ionos.com', 'ionos.co.uk'], hostinger: ['hostinger.com'], porkbun: ['porkbun.com'],
  hostless: ['hostless.cloud', 'hostless.app'], vercel: ['vercel.com'], aws: ['aws.amazon.com'], render: ['render.com'], netlify: ['netlify.com'], railway: ['railway.com', 'railway.app'], 'cloudflare-workers': ['cloudflare.com'],
  digitalocean: ['digitalocean.com'], heroku: ['heroku.com'], 'google-cloud': ['google.com'], azure: ['azure.com', 'microsoft.com'],
  lovable: ['lovable.dev'], replit: ['replit.com'], bolt: ['bolt.new', 'stackblitz.com'], base44: ['base44.com'], cursor: ['cursor.com', 'cursor.sh'],
  github: ['github.com'], gitlab: ['gitlab.com'], bitbucket: ['bitbucket.org', 'atlassian.com'],
  supabase: ['supabase.com', 'supabase.io'], mongodb: ['mongodb.com'], firebase: ['firebase.com', 'google.com'], neon: ['neon.com', 'neon.tech'],
  stripe: ['stripe.com'], paypal: ['paypal.com'], revenuecat: ['revenuecat.com'], paystack: ['paystack.com'], flutterwave: ['flutterwave.com'],
  'google-workspace': ['google.com'], gmail: ['google.com', 'gmail.com'], 'microsoft-365': ['microsoft.com', 'office.com'], outlook: ['outlook.com', 'microsoft.com'], slack: ['slack.com'], resend: ['resend.com'], sendgrid: ['sendgrid.com', 'twilio.com'],
  'apple-developer': ['apple.com'], 'google-play': ['google.com'], expo: ['expo.dev', 'expo.io'],
  auth0: ['auth0.com', 'okta.com'], clerk: ['clerk.com', 'clerk.dev'], 'google-sign-in': ['google.com'], 'apple-sign-in': ['apple.com'],
  openai: ['openai.com'], anthropic: ['anthropic.com', 'claude.ai', 'claude.com'], gemini: ['google.com'],
  meta: ['facebook.com', 'instagram.com', 'meta.com'], tiktok: ['tiktok.com'], 'google-ads': ['google.com'], linkedin: ['linkedin.com'], mailchimp: ['mailchimp.com'],
  'google-analytics': ['google.com'], clarity: ['clarity.ms', 'microsoft.com'], posthog: ['posthog.com'], mapbox: ['mapbox.com'], 'google-maps': ['google.com'], twilio: ['twilio.com'], sentry: ['sentry.io'],
  '1password': ['1password.com'], bitwarden: ['bitwarden.com'], keeper: ['keepersecurity.com'], dashlane: ['dashlane.com'], 'proton-pass': ['proton.me', 'protonmail.com'],
  'google-drive': ['google.com'], notion: ['notion.so', 'notion.com'], dropbox: ['dropbox.com'],
};
/** Every service run from one address. */
export const servicesAt = (domain: string) => (domain ? Object.keys(DOMAINS).filter((id) => DOMAINS[id]!.includes(domain.toLowerCase())) : []);
