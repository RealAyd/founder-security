import type { CategoryId } from './categories.ts';

type Guide = { url: string; note?: string };

export type Service = {
  id: string;
  name: string;
  category: CategoryId;
  /** Turning on two-step sign-in. Always the provider's own page. */
  secure?: Guide;
  /** True only where the provider's own documentation says accounts can use passkeys. */
  passkey?: true;
  /** Getting back in after losing a device. */
  recovery?: Guide;
  /** Seeing and removing people. */
  people?: Guide;
  /** Moving ownership to another account. */
  transfer?: Guide;
};

const google = {
  secure: { url: 'https://support.google.com/accounts/answer/185839' },
  passkey: true as const,
  recovery: { url: 'https://support.google.com/accounts/answer/1187538', note: 'Google gives you ten backup codes. Save them away from your phone.' },
};
const googleSignIn = 'You sign in with a Google account, so protect that Google account.';

/**
 * Every address here was opened and checked against the provider's own site.
 * Run `npm run check-links` to check them again: help pages move.
 */
export const SERVICES: Service[] = [
  // Domains
  { id: 'namecheap', name: 'Namecheap', category: 'domain',
    secure: { url: 'https://www.namecheap.com/support/knowledgebase/article.aspx/9253/45/how-can-i-enabledisable-twofactor-authentication/', note: 'Works with an authenticator app or a security key.' },
    people: { url: 'https://www.namecheap.com/support/knowledgebase/article.aspx/192/46/how-do-i-share-access-to-my-domain-with-other-users/', note: 'You can share a domain without sharing your password.' } },
  { id: 'godaddy', name: 'GoDaddy', category: 'domain',
    secure: { url: 'https://www.godaddy.com/help/enable-or-disable-free-2-step-verification-for-your-godaddy-account-7502' },
    people: { url: 'https://www.godaddy.com/help/invite-a-delegate-to-access-my-godaddy-account-12376', note: 'Use delegate access instead of sharing your password.' } },
  { id: 'cloudflare', name: 'Cloudflare', category: 'domain',
    secure: { url: 'https://developers.cloudflare.com/fundamentals/user-profiles/2fa/', note: 'Cloudflare recommends at least two different methods, plus backup codes.' },
    people: { url: 'https://developers.cloudflare.com/fundamentals/manage-members/manage/' } },
  { id: 'squarespace', name: 'Squarespace Domains', category: 'domain', passkey: true,
    secure: { url: 'https://support.squarespace.com/hc/en-us/articles/360000044827-Protect-your-account-with-two-factor-authentication' } },
  { id: 'ionos', name: 'IONOS', category: 'domain',
    secure: { url: 'https://www.ionos.com/help/web-security/two-factor-authentication-two-factor-authentication/using-an-authenticator-app-totp-for-two-factor-authentication/', note: 'Save the recovery code shown at the end. It works once.' } },
  { id: 'hostinger', name: 'Hostinger', category: 'domain',
    secure: { url: 'https://www.hostinger.com/support/4888148-how-to-set-up-two-factor-authentication-on-your-hostinger-account/', note: 'Choose the authenticator app over email codes. Backup codes are shown only once.' } },
  { id: 'porkbun', name: 'Porkbun', category: 'domain',
    secure: { url: 'https://kb.porkbun.com/article/19-how-to-enable-two-factor-authentication', note: 'Save the backup codes shown at the end.' },
    people: { url: 'https://kb.porkbun.com/article/220-how-to-grant-access-to-another-porkbun-user-as-an-authorized-account' } },

  // Hosting
  { id: 'hostless', name: 'Hostless', category: 'hosting' },
  { id: 'vercel', name: 'Vercel', category: 'hosting', passkey: true,
    secure: { url: 'https://vercel.com/docs/two-factor-authentication' },
    people: { url: 'https://vercel.com/docs/rbac/managing-team-members' },
    transfer: { url: 'https://vercel.com/docs/projects/transferring-projects' } },
  { id: 'aws', name: 'Amazon Web Services', category: 'hosting', passkey: true,
    secure: { url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa.html', note: 'Protect the root user first, then stop using it for daily work.' },
    recovery: { url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_mfa_lost-or-broken.html' },
    people: { url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/root-user-best-practices.html' } },
  { id: 'render', name: 'Render', category: 'hosting',
    secure: { url: 'https://render.com/docs/login-settings', note: 'You can require it for everyone in the workspace.' },
    people: { url: 'https://render.com/docs/team-members' } },
  { id: 'netlify', name: 'Netlify', category: 'hosting',
    secure: { url: 'https://docs.netlify.com/manage/workspaces-and-account/personal-user-settings/set-up-two-factor-authentication/', note: 'Recovery codes are shown only once.' },
    people: { url: 'https://docs.netlify.com/manage/workspaces-and-account/members/overview/' } },
  { id: 'railway', name: 'Railway', category: 'hosting',
    secure: { url: 'https://docs.railway.com/access/accounts' },
    people: { url: 'https://docs.railway.com/projects/project-members' } },
  { id: 'cloudflare-workers', name: 'Cloudflare Workers and Pages', category: 'hosting',
    secure: { url: 'https://developers.cloudflare.com/fundamentals/user-profiles/2fa/', note: 'Cloudflare recommends at least two different methods, plus backup codes.' },
    people: { url: 'https://developers.cloudflare.com/fundamentals/manage-members/manage/' } },
  { id: 'digitalocean', name: 'DigitalOcean', category: 'hosting',
    secure: { url: 'https://docs.digitalocean.com/platform/accounts/2fa/' },
    people: { url: 'https://docs.digitalocean.com/platform/teams/' } },
  { id: 'heroku', name: 'Heroku', category: 'hosting',
    secure: { url: 'https://devcenter.heroku.com/articles/multi-factor-authentication' } },
  { id: 'google-cloud', name: 'Google Cloud', category: 'hosting', passkey: true,
    secure: { url: 'https://docs.cloud.google.com/docs/authentication/mfa-requirement', note: googleSignIn }, recovery: google.recovery },
  { id: 'azure', name: 'Microsoft Azure', category: 'hosting', passkey: true,
    secure: { url: 'https://learn.microsoft.com/en-us/entra/identity/authentication/concept-mandatory-multifactor-authentication' } },

  // App builders
  { id: 'lovable', name: 'Lovable', category: 'builder',
    secure: { url: 'https://docs.lovable.dev/introduction/two-factor-authentication-2-fa' },
    recovery: { url: 'https://docs.lovable.dev/introduction/two-factor-authentication-2-fa', note: 'Lovable does not provide backup codes. Add a second method so one lost phone does not lock you out.' },
    people: { url: 'https://docs.lovable.dev/features/workspace-admin-settings' } },
  { id: 'replit', name: 'Replit', category: 'builder',
    secure: { url: 'https://replit.com/help/answers/does-replit-offer-built-in-multi-factor-authentication-for-my-account', note: 'Replit’s Core and Pro plans have no two-step sign-in of their own. Sign in with Google, GitHub or Apple and protect that account.' } },
  { id: 'bolt', name: 'Bolt', category: 'builder',
    secure: { url: 'https://support.bolt.new/building/security', note: 'Protect the account you sign in to Bolt with, and run Bolt’s project security check.' } },
  { id: 'base44', name: 'Base44', category: 'builder' },
  { id: 'cursor', name: 'Cursor', category: 'builder' },

  // Source code
  { id: 'github', name: 'GitHub', category: 'code', passkey: true,
    secure: { url: 'https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication' },
    recovery: { url: 'https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication-recovery-methods', note: 'Download the recovery codes when you turn it on.' },
    people: { url: 'https://docs.github.com/en/organizations/managing-membership-in-your-organization/removing-a-member-from-your-organization', note: 'Also check for outside collaborators and deploy keys.' },
    transfer: { url: 'https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository', note: 'A transfer keeps the history, issues and links.' } },
  { id: 'gitlab', name: 'GitLab', category: 'code', passkey: true,
    secure: { url: 'https://docs.gitlab.com/user/profile/account/two_factor_authentication/' },
    people: { url: 'https://docs.gitlab.com/user/project/members/' } },
  { id: 'bitbucket', name: 'Bitbucket', category: 'code', passkey: true,
    secure: { url: 'https://support.atlassian.com/atlassian-account/docs/manage-two-step-verification-for-your-atlassian-account/' } },

  // Databases
  { id: 'supabase', name: 'Supabase', category: 'database',
    secure: { url: 'https://supabase.com/docs/guides/platform/multi-factor-authentication' },
    recovery: { url: 'https://supabase.com/docs/guides/platform/multi-factor-authentication', note: 'Register a second authenticator app on another device and save your recovery codes.' },
    people: { url: 'https://supabase.com/docs/guides/platform/access-control' },
    transfer: { url: 'https://supabase.com/docs/guides/platform/project-transfer' } },
  { id: 'mongodb', name: 'MongoDB Atlas', category: 'database',
    secure: { url: 'https://www.mongodb.com/docs/atlas/security-multi-factor-authentication/', note: 'Atlas recommends setting up at least two methods.' },
    people: { url: 'https://www.mongodb.com/docs/atlas/access/manage-org-users/' } },
  { id: 'firebase', name: 'Firebase', category: 'database', ...google,
    secure: { url: google.secure.url, note: googleSignIn },
    people: { url: 'https://firebase.google.com/docs/projects/iam/overview' } },
  { id: 'neon', name: 'Neon', category: 'database', passkey: true,
    secure: { url: 'https://neon.com/docs/manage/accounts' } },

  // Payments
  { id: 'stripe', name: 'Stripe', category: 'payments', passkey: true,
    secure: { url: 'https://support.stripe.com/questions/enable-two-step-authentication', note: 'You can require it for everyone on the account.' },
    recovery: { url: 'https://support.stripe.com/questions/set-up-a-passkey-for-one-click-login', note: 'Keep the backup code, and set up more than one method.' },
    people: { url: 'https://docs.stripe.com/get-started/account/teams' } },
  { id: 'paypal', name: 'PayPal', category: 'payments',
    secure: { url: 'https://www.paypal.com/uk/cshelp/article/what-is-2-step-verification-and-how-do-i-turn-it-on-or-off-help167' } },
  { id: 'revenuecat', name: 'RevenueCat', category: 'payments',
    secure: { url: 'https://www.revenuecat.com/docs/welcome/set-up-revenuecat/security', note: 'Recovery codes are shown only once. Support may not be able to restore access without them.' },
    people: { url: 'https://www.revenuecat.com/docs/projects/collaborators' } },
  { id: 'paystack', name: 'Paystack', category: 'payments', passkey: true,
    secure: { url: 'https://support.paystack.com/en/articles/2132098', note: 'Administrators can require it for the whole team.' } },
  { id: 'flutterwave', name: 'Flutterwave', category: 'payments',
    secure: { url: 'https://flutterwave.com/mu/support/my-account/how-to-secure-your-flutterwave-for-business-account-with-2fa', note: 'Choose the authenticator app over SMS or email.' } },

  // Email and messaging
  { id: 'google-workspace', name: 'Google Workspace', category: 'email', ...google,
    secure: { url: 'https://knowledge.workspace.google.com/admin/security/protect-your-business-with-2-step-verification', note: 'As administrator you can require it for everyone.' },
    people: { url: 'https://knowledge.workspace.google.com/admin/users/delete-or-remove-a-user-from-your-organization', note: 'Transfer their files and email before you delete the account.' } },
  { id: 'gmail', name: 'Gmail', category: 'email', ...google },
  { id: 'microsoft-365', name: 'Microsoft 365', category: 'email', passkey: true,
    secure: { url: 'https://learn.microsoft.com/en-us/microsoft-365/security/set-up-multi-factor-authentication?view=o365-worldwide' },
    people: { url: 'https://learn.microsoft.com/en-us/microsoft-365/identity/remove-former-employee?view=o365-worldwide' } },
  { id: 'outlook', name: 'Outlook.com', category: 'email', passkey: true,
    secure: { url: 'https://support.microsoft.com/en-us/accounts-billing/security/how-to-use-two-step-verification-with-your-microsoft-account' },
    recovery: { url: 'https://support.microsoft.com/en-us/accounts-billing/manage/how-to-get-a-microsoft-account-recovery-code' } },
  { id: 'slack', name: 'Slack', category: 'email',
    secure: { url: 'https://slack.com/intl/en-gb/help/articles/204509068-Set-up-two-factor-authentication' },
    people: { url: 'https://slack.com/intl/en-gb/help/articles/204475027-Deactivate-a-members-account' } },
  { id: 'resend', name: 'Resend', category: 'email',
    secure: { url: 'https://resend.com/docs/knowledge-base/how-can-i-add-mfa', note: 'The recovery code is shown once and works once.' },
    people: { url: 'https://resend.com/docs/dashboard/settings/team' } },
  { id: 'sendgrid', name: 'SendGrid', category: 'email',
    secure: { url: 'https://www.twilio.com/docs/sendgrid/ui/account-and-settings/two-factor-authentication' } },

  // App stores
  { id: 'apple-developer', name: 'Apple Developer', category: 'stores',
    secure: { url: 'https://support.apple.com/en-gb/102660' },
    recovery: { url: 'https://support.apple.com/en-gb/109345' },
    people: { url: 'https://developer.apple.com/help/account/access/roles/' },
    transfer: { url: 'https://developer.apple.com/help/account/access/transfer-the-account-holder-role/', note: 'Only the Account Holder can hand the role to someone else.' } },
  { id: 'google-play', name: 'Google Play Console', category: 'stores', ...google,
    secure: { url: google.secure.url, note: googleSignIn },
    people: { url: 'https://support.google.com/googleplay/android-developer/answer/9844686' },
    transfer: { url: 'https://support.google.com/googleplay/android-developer/answer/6230247' } },
  { id: 'expo', name: 'Expo', category: 'stores',
    secure: { url: 'https://docs.expo.dev/accounts/two-factor/' },
    people: { url: 'https://docs.expo.dev/accounts/account-types/' } },

  // Customer sign-in
  { id: 'auth0', name: 'Auth0', category: 'signin',
    secure: { url: 'https://auth0.com/docs/get-started/manage-dashboard-access/add-change-remove-mfa', note: 'Without a recovery code or a second method, Auth0 warns the account may be unrecoverable.' } },
  { id: 'clerk', name: 'Clerk', category: 'signin',
    people: { url: 'https://clerk.com/docs/guides/dashboard/overview' } },
  { id: 'google-sign-in', name: 'Google sign-in', category: 'signin', ...google, secure: { url: google.secure.url, note: googleSignIn } },
  { id: 'apple-sign-in', name: 'Sign in with Apple', category: 'signin', secure: { url: 'https://support.apple.com/en-gb/102660' } },

  // AI services
  { id: 'openai', name: 'OpenAI', category: 'ai', passkey: true,
    secure: { url: 'https://help.openai.com/en/articles/7967234-managing-multi-factor-authentication-mfa' },
    people: { url: 'https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform' } },
  { id: 'anthropic', name: 'Claude (Anthropic)', category: 'ai',
    people: { url: 'https://support.claude.com/en/articles/10186004-claude-console-roles-and-permissions' } },
  { id: 'gemini', name: 'Google Gemini', category: 'ai', ...google, secure: { url: google.secure.url, note: googleSignIn } },

  // Marketing
  { id: 'meta', name: 'Meta (Facebook and Instagram)', category: 'marketing',
    secure: { url: 'https://www.facebook.com/business/help/216940652189296', note: 'You can require it for everyone in the business portfolio.' },
    people: { url: 'https://www.facebook.com/business/help/2169003770027706' } },
  { id: 'tiktok', name: 'TikTok for Business', category: 'marketing',
    secure: { url: 'https://ads.tiktok.com/resources/help/article/2-step-verification-business-center?lang=en' } },
  { id: 'google-ads', name: 'Google Ads', category: 'marketing', ...google,
    secure: { url: google.secure.url, note: googleSignIn },
    people: { url: 'https://support.google.com/google-ads/answer/6372672' } },
  { id: 'linkedin', name: 'LinkedIn', category: 'marketing',
    secure: { url: 'https://www.linkedin.com/help/linkedin/answer/a1381088' },
    people: { url: 'https://www.linkedin.com/help/linkedin/answer/a541981' } },
  { id: 'mailchimp', name: 'Mailchimp', category: 'marketing',
    secure: { url: 'https://mailchimp.com/help/set-up-a-two-factor-authentication-app-at-login/' },
    people: { url: 'https://mailchimp.com/help/manage-user-levels-in-your-account/' } },

  // Analytics
  { id: 'google-analytics', name: 'Google Analytics', category: 'analytics', ...google,
    secure: { url: google.secure.url, note: googleSignIn },
    people: { url: 'https://support.google.com/analytics/answer/9305788' } },
  { id: 'clarity', name: 'Microsoft Clarity', category: 'analytics' },
  { id: 'posthog', name: 'PostHog', category: 'analytics',
    people: { url: 'https://posthog.com/docs/settings/organizations' } },

  // Other services
  { id: 'mapbox', name: 'Mapbox', category: 'external',
    secure: { url: 'https://docs.mapbox.com/accounts/guides/settings/' } },
  { id: 'google-maps', name: 'Google Maps Platform', category: 'external', ...google, secure: { url: google.secure.url, note: googleSignIn } },
  { id: 'twilio', name: 'Twilio', category: 'external',
    secure: { url: 'https://help.twilio.com/articles/223136107' } },
  { id: 'sentry', name: 'Sentry', category: 'external',
    secure: { url: 'https://docs.sentry.io/account/user-settings/' },
    people: { url: 'https://docs.sentry.io/organization/membership/' } },

  // Password managers
  { id: '1password', name: '1Password', category: 'vault' },
  { id: 'bitwarden', name: 'Bitwarden', category: 'vault', secure: { url: 'https://bitwarden.com/help/setup-two-step-login/' } },
  { id: 'keeper', name: 'Keeper', category: 'vault' },
  { id: 'dashlane', name: 'Dashlane', category: 'vault' },
  { id: 'proton-pass', name: 'Proton Pass', category: 'vault' },

  // Company documents
  { id: 'google-drive', name: 'Google Drive', category: 'documents', ...google,
    secure: { url: google.secure.url, note: googleSignIn },
    transfer: { url: 'https://support.google.com/drive/answer/2494892' } },
  { id: 'notion', name: 'Notion', category: 'documents',
    secure: { url: 'https://www.notion.com/help/two-step-verification' } },
  { id: 'dropbox', name: 'Dropbox', category: 'documents',
    secure: { url: 'https://help.dropbox.com/account-access/enable-2-factor-authentication', note: 'Download the emergency recovery codes.' } },
];

const byId = new Map(SERVICES.map((s) => [s.id, s]));
export const serviceById = (id: string | null | undefined) => (id ? byId.get(id) : undefined);
export const servicesIn = (category: CategoryId) => SERVICES.filter((s) => s.category === category);
