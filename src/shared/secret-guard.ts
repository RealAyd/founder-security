/**
 * Stops passwords, keys and recovery codes from being typed into this product.
 *
 * It runs in the browser before anything is sent and again on the server before
 * anything is stored. It reports what kind of secret it saw, never the value.
 * It is a safety net and will miss things, so the forms also say what not to enter.
 */
export type SecretKind = { kind: string; label: string };

const KNOWN: [string, string, RegExp][] = [
  ['private_key', 'a private key', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['database_url', 'a database address with its password', /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql):\/\/[^\s:/@]{0,128}:[^\s@]{1,256}@/i],
  ['url_password', 'a web address with a password in it', /\bhttps?:\/\/[^\s:/@]{1,128}:[^\s@/]{1,256}@/i],
  ['stripe', 'a Stripe key', /\b(?:sk|rk)_(?:live|test)_[0-9a-zA-Z]{10,}|\bwhsec_[0-9a-zA-Z+/=]{16,}/],
  ['aws', 'an AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['github', 'a GitHub token', /\b(?:gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,})/],
  ['gitlab', 'a GitLab token', /\bglpat-[0-9A-Za-z_-]{16,}/],
  ['google', 'a Google key', /\bAIza[0-9A-Za-z_-]{30,}|\bya29\.[0-9A-Za-z_-]{20,}|\bGOCSPX-[0-9A-Za-z_-]{16,}/],
  ['ai_key', 'an AI service key', /\bsk-(?:ant-|proj-|svcacct-)?[0-9A-Za-z_-]{20,}/],
  ['slack', 'a Slack token', /\bxox[abeoprs]-[0-9A-Za-z-]{10,}/],
  // Anyone who has one of these addresses can post in the channel, so the address itself is the secret.
  ['webhook', 'a private address for posting messages', /\bhooks\.slack\.com\/(?:services|workflows|triggers)\/[\w/-]{16,}|\bdiscord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]{16,}/i],
  ['email_key', 'an email service key', /\bSG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{16,}|\bre_[0-9A-Za-z]{6,}_[0-9A-Za-z]{16,}|\bkey-[0-9a-f]{32}\b/],
  ['supabase', 'a Supabase key', /\bsb[ps]_(?:secret_)?[0-9A-Za-z_-]{20,}|\bsb_secret_[0-9A-Za-z_-]{16,}/],
  ['package_token', 'a package registry token', /\bnpm_[0-9A-Za-z]{30,}|\bpypi-[0-9A-Za-z_-]{30,}/],
  ['mapbox', 'a secret Mapbox token', /\bsk\.eyJ[0-9A-Za-z_-]{20,}/],
  // Only the second and third parts, because looking for the first one as well gets very slow on long text.
  ['signed_token', 'an access token', /\.eyJ[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_-]{8,}/],
  ['link_token', 'a link with an access token in it', /[?&](?:access_token|api_?key|token|secret|password|sig|signature)=[^\s&]{12,}/i],
];

/** "password: hunter22" and similar. The value must look like a password, not an ordinary word. */
const LABELLED = /\b(?:pass(?:word|code|phrase)?|pwd|pin|secret|api[ _-]?key|token|recovery[ _-]?code|2fa|otp)s?\b\s*(?:is|are|=|:)\s*["'`]?([^\s"'`,;]{4,200})/gi;
const ORDINARY = /^(?:[a-z]+|[A-Z]?[a-z]+)[.!?)]*$/;

function looksRandom(word: string): boolean {
  if (word.length < 28 || word.length > 512 || /[^0-9A-Za-z+/=_.-]/.test(word)) return false;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(word)) return false;
  // A file or web address, unless there are letters between its first digit and its last.
  if (/^[\w-]+(?:\.[\w-]+)+$/.test(word) && !/[a-z]/i.test(word.slice(word.search(/\d/), word.search(/\d\D*$/)))) return false;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/].filter((r) => r.test(word)).length;
  if (kinds < 2 || !/\d/.test(word)) return false;
  const counts = new Map<string, number>();
  for (const ch of word) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const n of counts.values()) entropy -= (n / word.length) * Math.log2(n / word.length);
  return entropy >= 3.4;
}

function isCardNumber(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) n = n > 4 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return sum % 10 === 0;
}

export function findSecrets(input: string): SecretKind[] {
  if (!input) return [];
  const found = new Map<string, string>();
  for (const [kind, label, pattern] of KNOWN) if (pattern.test(input)) found.set(kind, label);

  // Addresses are full of long random-looking parts that are not secret, so look at the rest without them.
  const prose = input.replace(/\bhttps?:\/\/\S+/gi, ' ').replace(/(?<=^|[\s<(])[^\s@<(]{1,128}@[^\s@]{1,255}/g, ' ');

  for (const match of prose.matchAll(LABELLED)) {
    const value = match[1]!;
    if (!ORDINARY.test(value) && (/\d/.test(value) || /[^\w.-]/.test(value) || /[a-z][A-Z]|[A-Z]{2}[a-z]/.test(value))) found.set('password', 'a password');
  }
  if (!found.size && prose.split(/[\s"'`<>(),;:]+/).some(looksRandom)) found.set('unknown', 'a key or token');

  const codes = prose.match(/\b[0-9a-z]{4,6}[- ][0-9a-z]{4,6}\b/gi)?.filter((c) => /\d/.test(c)) ?? [];
  const bareCodes = prose.match(/(?:^|\s)\d{6,10}(?=\s|$)/g) ?? [];
  if (codes.length >= 4 || bareCodes.length >= 4) found.set('recovery_codes', 'a set of recovery codes');

  for (const run of prose.match(/\b\d(?:[ -]?\d){12,18}\b/g) ?? []) {
    if (isCardNumber(run.replace(/\D/g, ''))) found.set('card', 'a payment card number');
  }
  return [...found].map(([kind, label]) => ({ kind, label }));
}

/** Checks every piece of text inside a request, however deeply nested. */
export function findSecretsIn(value: unknown): SecretKind[] {
  if (typeof value === 'string') return findSecrets(value);
  if (Array.isArray(value)) return dedupe(value.flatMap(findSecretsIn));
  if (value && typeof value === 'object') return dedupe(Object.values(value).flatMap(findSecretsIn));
  return [];
}
const dedupe = (items: SecretKind[]) => [...new Map(items.map((i) => [i.kind, i])).values()];

export const secretMessage = (found: SecretKind[]) =>
  `This looks like it contains ${found.map((f) => f.label).join(' and ')}. Remove it, keep it in your password manager, and write where it is kept instead.`;
