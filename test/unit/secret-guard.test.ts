import { describe, expect, it } from 'vitest';
import { findSecrets, findSecretsIn, secretMessage } from '../../src/shared/secret-guard.ts';

// Built from pieces so that no complete-looking key is ever written in this repository.
const abc = 'aB3dE5gH7jK9mN2pQ4rS6tU8vW1xY3z';
const join = (...parts: string[]) => parts.join('');
const kinds = (text: string) => findSecrets(text).map((f) => f.kind);

describe('secret guard: things it must stop', () => {
  const cases: [string, string, string][] = [
    ['Stripe secret key', join('sk', '_live_', abc), 'stripe'],
    ['Stripe restricted key', join('rk', '_test_', abc), 'stripe'],
    ['Stripe webhook secret', join('wh', 'sec_', abc), 'stripe'],
    ['AWS access key', join('AK', 'IA', 'ABCDEFGH23456789'), 'aws'],
    ['GitHub token', join('gh', 'p_', abc), 'github'],
    ['GitHub fine-grained token', join('github', '_pat_', abc), 'github'],
    ['GitLab token', join('gl', 'pat-', abc), 'gitlab'],
    ['Google API key', join('AI', 'za', abc, 'abcd'), 'google'],
    ['OpenAI key', join('sk', '-proj-', abc), 'ai_key'],
    ['Claude key', join('sk', '-ant-', 'api03-', abc), 'ai_key'],
    ['Slack token', join('xo', 'xb-', '123456789012-', abc), 'slack'],
    ['Slack posting address', join('https://hooks.', 'slack.com/services/', 'T01ABCDEF/B01ABCDEF/', abc), 'webhook'],
    ['Discord posting address', join('https://discord.com/api/', 'webhooks/', '123456789012345678/', abc), 'webhook'],
    ['SendGrid key', join('S', 'G.', abc, '.', abc), 'email_key'],
    ['Resend key', join('r', 'e_', 'abcDEF12_', abc), 'email_key'],
    ['Supabase secret key', join('sb', '_secret_', abc), 'supabase'],
    ['npm token', join('np', 'm_', abc, 'abcde'), 'package_token'],
    ['signed token', join('ey', 'JhbGciOi', abc, '.ey', 'JzdWIiOi', abc, '.', abc), 'signed_token'],
    ['database address', join('postgres', '://admin:', 'pa55word', '@db.example.com:5432/app'), 'database_url'],
    ['address with a password', join('https', '://admin:', 'pa55word', '@example.com'), 'url_password'],
    ['private key', join('-----BEGIN ', 'RSA PRIVATE', ' KEY-----'), 'private_key'],
    ['link with a token', join('https://example.com/file?', 'access_token=', abc), 'link_token'],
    ['labelled password', 'The password is hunter22!', 'password'],
    ['labelled with a colon', 'pwd: Summer2024', 'password'],
    ['labelled PIN', 'pin = 4829', 'password'],
    ['unknown random string', `use ${abc}Zq7 for the server`, 'unknown'],
    ['recovery codes', 'a1b2-c3d4 e5f6-g7h8 j9k1-l2m3 n4p5-q6r7', 'recovery_codes'],
    ['numeric recovery codes', '12345678 23456789 34567890 45678901', 'recovery_codes'],
    ['card number', join('4242 4242', ' 4242 4242'), 'card'],
  ];
  it.each(cases)('%s', (_name, text, kind) => {
    expect(kinds(text)).toContain(kind);
    expect(kinds(`Hello, here it is: ${text}\nThanks`)).toContain(kind);
  });
});

describe('secret guard: ordinary writing it must let through', () => {
  it.each([
    'The password is stored in 1Password under Hosting.',
    'Password: stored in the vault',
    'Recovery codes are printed and kept in the safe at home.',
    'We agreed with Alex on 14 March 2026 that the domain moves by Friday.',
    'See https://docs.google.com/document/d/1A2b3C4d5E6f7G8h9I0jKlMnOpQrStUvWxYz123456789/edit',
    'https://github.com/example/app/commit/9fceb02d0ae598e95dc970b74767f19372d61af8',
    'Invoice INV-2026-00123 for £499.00, phone 01632 960 114 or 020 7946 0958',
    'Call +44 20 7946 0958, 01632 960 001, 01632 960 002 and 07700 900 123',
    'Company number 12345678, VAT GB 123 4567 89',
    'Alerts go to https://larkrise.slack.com/archives/C01ABCDEFGH and https://discord.com/channels/123456789012345678/234567890123456789',
    'Row 550e8400-e29b-41d4-a716-446655440000 was updated',
    'internationalisation-and-localisation-of-the-application',
    'Contact person.name+billing@a-very-long-company-name-example.co.uk',
    'API key for sending email. Token expires in March.',
    'Our 2FA is on for every account.',
    'Backups run on 2026-12-01, 2026-12-08, 2026-12-15 and 2026-12-22',
    'Ọláìyá and Ẹniọlá both have administrator access.',
    '',
  ])('%s', (text) => expect(findSecrets(text)).toEqual([]));
});

describe('secret guard: requests', () => {
  it('finds a secret however deeply it is nested', () => {
    expect(findSecretsIn({ a: ['fine', { b: { c: join('sk', '_live_', abc) } }], n: 3, x: null }).map((f) => f.kind)).toEqual(['stripe']);
  });
  it('never repeats the value in what it reports', () => {
    const value = join('sk', '_live_', abc);
    const found = findSecrets(value);
    expect(JSON.stringify(found) + secretMessage(found)).not.toContain(abc);
  });
  it('stays fast on long, awkward input', () => {
    const started = performance.now();
    for (const text of ['a'.repeat(20_000), 'password: '.repeat(2_000), '1 '.repeat(10_000), 'a1-'.repeat(7_000), 'https://'.repeat(2_500), 'eyJ'.repeat(7_000)]) findSecrets(text);
    expect(performance.now() - started).toBeLessThan(400);
  });
  // As long as the server will read. Checking it must not take longer than a request is allowed.
  it.each([
    ['the start of a token, over and over', 'eyJ-'.repeat(50_000)],
    ['two-part words with digits only at the front', `${'1'.repeat(170)}${'a'.repeat(330)}.b `.repeat(390)],
    ['dots', '.eyJaaaaaaaaa'.repeat(15_000)],
    ['labels with nothing after them', 'pin:   '.repeat(28_000)],
    ['at signs', 'a@'.repeat(100_000)],
    ['open brackets', '('.repeat(200_000)],
    ['the start of a private key', '-----BEGIN PRIVATE '.repeat(10_000)],
    ['card-like digits', '4-'.repeat(100_000)],
  ])('stays fast on 200,000 characters of %s', (_name, text) => {
    const started = performance.now();
    findSecrets(text);
    expect(performance.now() - started).toBeLessThan(400);
  });
});
