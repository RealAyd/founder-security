import { describe, expect, it } from 'vitest';
import { readCode } from '../../src/worker/watch/code.ts';
import { isPrivate } from '../../src/worker/watch/outside.ts';
import { siteFor, tidy } from '../../src/worker/watch/site.ts';
import { quickest } from '../quickest.ts';

/* Put together here, so nothing in this file looks like a real key to whoever scans it. */
const join = (...parts: string[]) => parts.join('');
const letters = (n: number) => 'aB3dE6gH9jK2mN5pQ8rS1tU4vW7xY0z'.repeat(8).slice(0, n);
const hex = (n: number) => '0123456789abcdef'.repeat(8).slice(0, n);
const service = ['{"alg":"HS256","typ":"JWT"}', '{"iss":"supabase","ref":"abcdefghijklmnopqrst","role":"service_role"}', 'pretend signature, not real'].map((p) => btoa(p).replace(/=+$/, '')).join('.');

const KEYS: [what: string, value: string, around?: string][] = [
  ['A Paystack secret key', join('sk_', 'live_', hex(40))],
  ['A Stripe secret key', join('sk_', 'live_', '51', letters(90))],
  ['A Stripe secret key', join('rk_', 'live_', letters(40))],
  ['A Clerk secret key', join('sk_', 'live_', letters(40))],
  ['A secret key for testing', join('sk_', 'test_', letters(40))],
  ['A Claude (Anthropic) key', join('sk-', 'ant-', 'api03-', letters(60))],
  ['An OpenAI key', join('sk-', 'proj-', letters(60))],
  ['An OpenAI key', join('sk-', letters(20), 'T3Blbk', 'FJ', letters(20))],
  ['An Amazon Web Services key', join('AK', 'IA', 'ABCDEFGHIJKLMNOP'), `,secret:"${letters(40)}"`],
  ['A private key', join('-----BEGIN ', 'PRIVATE KEY-----', '\\n', letters(64))],
  ['A GitHub key', join('gh', 'p_', letters(36))],
  ['A GitHub key', join('github', '_pat_', letters(80))],
  ['A Slack key', join('xo', 'xb-', '123456789012-', letters(30))],
  ['A Slack address that posts to your channel', join('https://hooks.', 'slack.com/services/T0ABCDEFG/B0ABCDEFG/', letters(24))],
  ['A Discord address that posts to your channel', join('https://discord.', 'com/api/webhooks/123456789012345678/', letters(68))],
  ['A SendGrid key', join('S', 'G.', letters(22), '.', letters(43))],
  ['A Resend key', join('re', '_', letters(8), '_', letters(24))],
  ['A Supabase secret key', join('sb_', 'secret_', letters(30))],
  ['A Supabase service key', service],
  ['A Flutterwave secret key', join('FLW', 'SECK-', hex(32), '-X')],
  ['Your database’s address and password', join('postgresql', '://owner:', 'S0mething-Long', '@db.shop.example.org:5432/live')],
  ['Your database’s address and password', join('mongodb', '+srv://owner:', 'S0mething-Long', '@cluster0.shop.mongodb.net')],
  ['A Shopify key', join('shp', 'at_', hex(32))],
  ['An npm key', join('np', 'm_', letters(36))],
  ['A Hugging Face key', join('h', 'f_', letters(34))],
  ['A Groq key', join('gs', 'k_', letters(52))],
  ['An xAI key', join('xa', 'i-', letters(80))],
  ['A Replicate key', join('r', '8_', letters(37))],
  ['A key that proves messages come from Stripe or another service', join('wh', 'sec_', letters(32))],
  ['An Airtable key', join('pa', 't', letters(14), '.', hex(64))],
  ['A Notion key', join('nt', 'n_', letters(46))],
  ['A Linear key', join('lin', '_api_', letters(40))],
  ['A Telegram bot key', join('1234567890', ':A', 'A', letters(33))],
  ['A Mailgun key', join('ke', 'y-', hex(32)), ',host:"api.mailgun.net"'],
];

describe('keys in a website’s code', () => {
  it.each(KEYS)('finds %s', (what, value, around = '') => {
    for (const code of [`const a="${value}"${around};`, `x={k:'${value}'${around}}`, `${'var z=1;'.repeat(60)}\`${value}\`${around}${'var y=2;'.repeat(60)}`]) expect(readCode(code).secrets.map((h) => h.what), code.slice(0, 60)).toEqual([what]);
  });
  it('finds every one when they’re all side by side', () => {
    const all = readCode(`const all=[${KEYS.slice(0, 18).map(([, v, around]) => `"${v}"${around ? `,"${letters(40)}"` : ''}`).join(',')}]`).secrets.map((h) => h.what);
    expect(new Set(all)).toEqual(new Set(KEYS.slice(0, 18).map(([w]) => w)));
  });
  it('leaves alone what only looks like one', () => {
    for (const code of [
      'const a="sk_live_";', 'if(k.startsWith("sk_live_"))', join('"re', '_render_something_very_long_name_here"'), '"task-proj-list"', 'postgres://user:password@localhost/db', join('"mysql', '://root:<password>@db.shop.org"'),
      `"-----BEGIN PRIVATE KEY-----"`, `"${join('AK', 'IA', 'ABCDEFGHIJKLMNOP')}"`, `"${join('ke', 'y-', hex(32))}"`, 'a.b.c.d', `key="monkey-${hex(32)}"`, '"npm_config_registry_url"', `"half_${letters(34)}"`, `"${join('sk-', 'ant-', 'learn-more')}"`,
    ]) expect(readCode(code).secrets, code).toEqual([]);
  });
  it('knows a public key is meant to be there', () => {
    const stripe = `${join('pk_', 'live_')}51${letters(60)}`;
    const clerk = join('pk_', 'test_', btoa('happy-owl-12.clerk.accounts.dev$').replace(/=+$/, ''));
    const paystack = join('pk_', 'test_', hex(40));
    const read = readCode(`a="${stripe}";b="${clerk}";c="${paystack}";d="${join('sb_', 'publishable_', letters(30))}"`);
    expect(read.secrets).toEqual([]);
    expect(read.practice).toEqual([{ service: 'Stripe', live: true }, { service: 'Clerk', live: false }, { service: 'Paystack', live: false }]);
    expect(read.publishable).toContain('publishable');
  });
  it('isn’t slowed down by code made to slow it down', async () => {
    const nasty = [`${'eyJ'.repeat(200_000)}`, `${'.eyJ'.repeat(150_000)}`, `${'://a.'.repeat(120_000)}`, `${'_live_sk_live_'.repeat(50_000)}`, `"${'postgres://a:'.repeat(50_000)}`, '-----BEGIN PRIVATE KEY-----'.repeat(20_000), `${'/*!'.repeat(200_000)}`, `${'assets/'.repeat(80_000)}.js"`,
      `${'redis://a:'.repeat(100_000)}`, `${'mongodb+srv://a:'.repeat(60_000)}`, `${'https://hooks.slack.com/services/T0ABCDEFG/'.repeat(20_000)}`, `${'.eyJabcdefgh'.repeat(80_000)}`];
    for (const code of nasty) expect(await quickest(() => readCode(code), 300), code.slice(0, 40)).toBeLessThan(300);
  });
  it('says when it gave up before the end, so nothing is called put right that it didn’t get to', () => {
    expect(readCode(`const a = "${'x'.repeat(5000)}";`).whole).toBe(true);
    expect(readCode('redis://a:'.repeat(1000)).whole).toBe(false);
    expect(readCode('fetch("https://a.example.org/1");'.repeat(7000)).whole).toBe(false);
  });
});

describe('where a website sits', () => {
  it('knows which part of an address is owned', () => {
    expect(siteFor('example.co.uk')).toEqual({ host: 'example.co.uk', domain: 'example.co.uk', borrowed: null });
    expect(siteFor('a.shop.example.co.uk')).toEqual({ host: 'a.shop.example.co.uk', domain: 'example.co.uk', borrowed: null });
    expect(siteFor('tidy-tiger.lovable.app')).toEqual({ host: 'tidy-tiger.lovable.app', domain: 'tidy-tiger.lovable.app', borrowed: 'lovable.app' });
    expect(siteFor('shop.hostless.app')).toEqual({ host: 'shop.hostless.app', domain: 'shop.hostless.app', borrowed: 'hostless.app' });
  });
  it('knows the companies that lend out addresses, so one customer’s website isn’t taken for part of another’s', () => {
    for (const host of ['ada.godaddysites.com', 'ada.wordpress.com', 'ada.weebly.com', 'ada.substack.com', 'ada.ghost.io', 'ada.myportfolio.com', 'ada.my.canva.site', 'ada.up.railway.app', 'ada.wixsite.com', 'ada.netlify.app', 'ada.github.io', 'ada.replit.app', 'ada.base44.app']) {
      expect(siteFor(host)?.domain, host).toBe(host);
      expect(siteFor(host)?.borrowed, host).toBeTruthy();
      expect(siteFor(`shop.${host}`)?.domain, host).toBe(host);
    }
  });
  it('knows which numbers are private, and which only look it', () => {
    for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '192.0.0.8', '192.0.2.1', '100.64.0.1', '198.18.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fd00::1', 'fe80::1']) expect(isPrivate(ip), ip).toBe(true);
    for (const ip of ['192.0.78.24', '192.0.66.2', '172.32.0.1', '100.128.0.1', '198.20.0.1', '8.8.8.8', '2606:4700::1111']) expect(isPrivate(ip), ip).toBe(false);
  });
  it('refuses an ending that many websites share', () => {
    for (const ending of ['co.uk', 'com', 'lovable.app', 'hostless.app', 'vercel.app']) expect(siteFor(ending), ending).toBeNull();
  });
  it('keeps words from a website short, in one piece and in order', () => {
    expect(tidy('  a\n\tb\u202Ec\u0000d  ')).toBe('a b c d');
    expect(tidy('x'.repeat(500))).toHaveLength(160);
    // An emoji takes up two places, and half of one can't be saved.
    for (const words of [`${'x'.repeat(158)}😀😀`, `${'x'.repeat(157)}😀😀😀`, '😀'.repeat(200), 'a\uD83D b', 'a\uDE00 b']) expect(tidy(words).isWellFormed(), JSON.stringify(words.slice(-8))).toBe(true);
  });
});
