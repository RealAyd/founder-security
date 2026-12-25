import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/worker/index.ts';

const HOME = 'https://test-copy.example';
const CODE = 'k7mq-x2vd-9rwt-hb4n';
type Visit = { method?: string; code?: string; cookie?: string; ip?: string; type?: string; home?: string };

/** The test copy, with a stand-in for the pages Cloudflare holds. It has everything except /nowhere, and says which ones were handed over. */
function copy(settings: Record<string, string | undefined> = {}) {
  const handedOver: string[] = [];
  const bindings = {
    ...env, APP_ENV: 'staging', APP_ORIGIN: HOME, TEST_COPY_CODE: CODE, ...settings,
    ASSETS: {
      fetch: async (r: Request | URL) => {
        const path = new URL(r instanceof URL ? r : r.url).pathname;
        handedOver.push(path);
        return path === '/nowhere' ? new Response(null, { status: 404 }) : new Response(`the page at ${path}`, { headers: { 'cache-control': 'max-age=60' } });
      },
    },
  } as unknown as typeof env;
  const visit = async (path: string, { method = 'GET', code, cookie = '', ip = '198.51.100.1', type = 'application/x-www-form-urlencoded', home = HOME }: Visit = {}) => {
    const body = code === undefined ? undefined : `code=${encodeURIComponent(code)}`;
    const res = await app.fetch(new Request(`${home}${path}`, {
      method: body === undefined ? method : 'POST', redirect: 'manual', body,
      headers: { 'cf-connecting-ip': ip, cookie, ...(body === undefined ? {} : { 'content-type': type, 'content-length': String(body.length) }) },
    }), bindings, createExecutionContext());
    return { status: res.status, text: await res.text(), headers: res.headers };
  };
  const letIn = async (code = CODE, ip?: string) => (await visit('/', { code, ip })).headers.get('set-cookie')?.split(';')[0] ?? '';
  return { visit, letIn, handedOver };
}

describe('the private test copy', () => {
  it('opens nothing without its code', async () => {
    const { visit, handedOver } = copy();
    for (const path of ['/', '/pricing', '/check', '/nowhere', '/assets/app-1234.js', '/fonts/x.woff2', '/robots.txt', '/_headers', '/.well-known/security.txt', '/app', '/app/plan', '/app-shell', '//api/me', '/API/me']) {
      const { status, text, headers } = await visit(path);
      expect([path, status]).toEqual([path, 401]);
      expect(text).toContain('This is a private test copy');
      expect(headers.get('x-robots-tag')).toBe('noindex');
      expect(headers.get('cache-control')).toBe('no-store');
    }
    for (const method of ['HEAD', 'PUT', 'DELETE', 'OPTIONS']) expect((await visit('/pricing', { method })).status).toBe(401);
    expect(handedOver).toEqual([]);
  });

  it('keeps the API shut too, whatever is asked for', async () => {
    const { visit } = copy();
    for (const [method, path] of [['GET', '/api/me'], ['POST', '/api/auth/code'], ['POST', '/api/enquiries'], ['GET', '/api/staff/summary'], ['POST', '/api/stripe/webhook/'], ['GET', '/api/nothing']] as const) {
      const { status, text } = await visit(path, { method });
      expect([path, status, JSON.parse(text).error.code]).toEqual([path, 401, 'locked']);
    }
    // Stripe can't type a code, so its one address answers for itself. Card payments aren't set up here, so that answer is no.
    const { text } = await visit('/api/stripe/webhook', { method: 'POST' });
    expect(JSON.parse(text).error.code).not.toBe('locked');
  });

  it('opens for the code, however it’s typed, and takes you where you were going', async () => {
    const { visit, handedOver } = copy();
    const { status, headers } = await visit('/app/plan?from=email', { code: ' K7MQ x2vd-9rwtHB4N ' });
    expect([status, headers.get('location')]).toEqual([303, `${HOME}/app/plan?from=email`]);
    const set = headers.get('set-cookie')!;
    expect(set).toMatch(/^__Host-door=[0-9a-f]{64}; Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    const cookie = set.split(';')[0]!;
    expect(cookie).not.toContain(CODE);

    for (const path of ['/', '/pricing', '/assets/app-1234.js']) expect(await visit(path, { cookie })).toMatchObject({ status: 200, text: `the page at ${path}` });
    expect(handedOver).toEqual(['/', '/pricing', '/assets/app-1234.js']);
    expect(JSON.parse((await visit('/api/me', { cookie })).text).error.code).toBe('signed_out');
    expect(JSON.parse((await visit('/api/nothing', { cookie })).text).error.code).toBe('not_found');
    // Pressing the button twice does no harm.
    expect((await visit('/pricing', { cookie, code: 'anything' })).status).toBe(303);
  });

  it('turns away a wrong code, and stops somebody trying one after another', async () => {
    const { visit, handedOver } = copy();
    const ip = '198.51.100.77';
    for (const code of ['', 'k7mq', `${CODE}x`, 'undefined', '-'.repeat(2000)]) {
      const { status, headers } = await visit('/', { code, ip });
      expect([code.slice(0, 20), status, headers.get('set-cookie')]).toEqual([code.slice(0, 20), 403, null]);
    }
    expect((await visit('/', { code: CODE, ip, type: 'text/plain' })).status).toBe(403);
    for (let i = 6; i < 20; i += 1) await visit('/', { code: `guess ${i}`, ip });
    const { status, text } = await visit('/', { code: CODE, ip });
    expect(status).toBe(429);
    expect(text).toContain('Too many tries');
    // Somebody else, somewhere else, can still get in.
    expect((await visit('/', { code: CODE, ip: '198.51.100.78' })).status).toBe(303);
    expect(handedOver).toEqual([]);
  });

  it('stays shut when nobody has set a proper code', async () => {
    for (const TEST_COPY_CODE of [undefined, '', '   ', '------------', 'short']) {
      const { visit, handedOver } = copy({ TEST_COPY_CODE });
      expect((await visit('/')).status).toBe(503);
      expect((await visit('/', { code: TEST_COPY_CODE ?? '' })).status).toBe(503);
      expect((await visit('/api/me')).status).toBe(401);
      expect(handedOver).toEqual([]);
    }
  });

  it('shuts everybody out when the code is changed, and never sends them to another site', async () => {
    const cookie = await copy().letIn();
    expect((await copy().visit('/', { cookie })).status).toBe(200);
    expect((await copy({ TEST_COPY_CODE: 'a-new-code-for-everybody' }).visit('/', { cookie })).status).toBe(401);
    const { headers } = await copy().visit('//evil.example/page', { code: CODE });
    expect(new URL(headers.get('location')!).host).toBe('test-copy.example');
  });

  it('isn’t on the live copy', async () => {
    const live = copy({ APP_ENV: 'production' });
    expect((await live.visit('/app')).status).toBe(200);
    expect(JSON.parse((await live.visit('/api/me')).text).error.code).toBe('signed_out');
  });
});

describe('a visit that isn’t encrypted', () => {
  const home = HOME.replace('https:', 'http:');

  it.each(['production', 'staging'])('is moved to https on the %s copy, before anything is answered', async (APP_ENV) => {
    const { visit, letIn, handedOver } = copy({ APP_ENV });
    const cookie = await letIn();
    handedOver.length = 0;
    for (const path of ['/', '/app/plan?from=email', '/api/me', '/nowhere']) {
      const { status, text, headers } = await visit(path, { cookie, home });
      expect([status, headers.get('location'), text]).toEqual([301, `${HOME}${path}`, '']);
    }
    expect(handedOver).toEqual([]);
  });

  it.each(['production', 'staging'])('can’t send anything on the %s copy, not even the right code', async (APP_ENV) => {
    for (const path of ['/', '/api/auth/code', '/api/stripe/webhook']) {
      const { status, text, headers } = await copy({ APP_ENV }).visit(path, { code: CODE, home });
      expect([path, status, JSON.parse(text).error.code, headers.get('set-cookie')]).toEqual([path, 403, 'not_encrypted', null]);
    }
  });
});

describe('an address with nothing at it', () => {
  it.each(['production', 'staging'])('gets our “not found” page on the %s copy, and no browser keeps that answer', async (APP_ENV) => {
    const { visit, letIn } = copy({ APP_ENV });
    const { status, text, headers } = await visit('/nowhere', { cookie: APP_ENV === 'staging' ? await letIn() : '' });
    expect([status, text]).toEqual([404, 'the page at /404']);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(headers.get('content-security-policy')).toContain("default-src 'none'");
  });
});
