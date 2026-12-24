type Link = { label: string; url: string };

export type Vault = {
  id: string;
  name: string;
  suits: string;
  start: Link;
  import?: Link;
  share?: Link;
  emergency?: Link;
};

/** Established password managers. We recommend choosing one; we do not make one and we are not paid to name these. */
export const VAULTS: Vault[] = [
  { id: '1password', name: '1Password', suits: 'Small teams that want shared vaults and a printed emergency kit.',
    start: { label: 'Get started with 1Password', url: 'https://support.1password.com/explore/get-started/' },
    import: { label: 'Move your passwords in', url: 'https://support.1password.com/import/' },
    share: { label: 'Create and share vaults', url: 'https://support.1password.com/create-share-vaults/' },
    emergency: { label: 'Save your Emergency Kit', url: 'https://support.1password.com/emergency-kit/' } },
  { id: 'bitwarden', name: 'Bitwarden', suits: 'Founders who want a free start and open source software.',
    start: { label: 'Get started with Bitwarden', url: 'https://bitwarden.com/help/getting-started-webvault/' },
    import: { label: 'Move your passwords in', url: 'https://bitwarden.com/help/import-data/' },
    share: { label: 'Share through an organisation', url: 'https://bitwarden.com/help/about-organizations/' },
    emergency: { label: 'Set up emergency access', url: 'https://bitwarden.com/help/emergency-access/' } },
  { id: 'proton-pass', name: 'Proton Pass', suits: 'Businesses already using Proton for email.',
    start: { label: 'Get started with Proton Pass', url: 'https://proton.me/support/pass' },
    import: { label: 'Move your passwords in', url: 'https://proton.me/support/pass-import' },
    emergency: { label: 'Set up emergency access', url: 'https://proton.me/support/emergency-access' } },
  { id: 'keeper', name: 'Keeper', suits: 'Teams that want detailed control over who sees what.',
    start: { label: 'Get started with Keeper', url: 'https://docs.keeper.io/user-guides' },
    import: { label: 'Move your passwords in', url: 'https://docs.keeper.io/user-guides/import-records-1/import-overview' },
    emergency: { label: 'Set up emergency access', url: 'https://docs.keeper.io/user-guides/emergency-access' } },
  { id: 'dashlane', name: 'Dashlane', suits: 'Teams that mostly work in the browser.',
    start: { label: 'Visit Dashlane', url: 'https://www.dashlane.com/' } },
];

/** Where an application's own keys belong. A password manager is for people; these are for software. */
export const SECRET_MANAGERS: Link[] = [
  { label: 'AWS Secrets Manager', url: 'https://docs.aws.amazon.com/secretsmanager/latest/userguide/intro.html' },
  { label: 'Google Secret Manager', url: 'https://docs.cloud.google.com/secret-manager/docs/overview' },
  { label: 'Azure Key Vault', url: 'https://learn.microsoft.com/en-us/azure/key-vault/general/overview' },
  { label: 'Cloudflare secrets', url: 'https://developers.cloudflare.com/workers/configuration/secrets/' },
  { label: 'Replit secrets', url: 'https://docs.replit.com/core-concepts/project-editor/app-setup/secrets' },
];
