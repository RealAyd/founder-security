import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { brand } from '../../shared/brand.ts';
import { PAGE_HEADERS } from '../../shared/headers.ts';
import { isTestCopy } from '../env.ts';
import { fingerprint, newToken, sameText } from './crypto.ts';
import { type App, callerIp, connect, cookieName, cookieOptions, type Ctx, DAY, Problem } from './http.ts';
import { within } from './limits.ts';

const DAYS_OPEN = 30;
/** People type or paste it on a phone, so capitals, spaces and dashes don't matter. */
const plain = (code: unknown) => (typeof code === 'string' ? code.toLowerCase().replace(/[^a-z0-9]/g, '') : '');

/**
 * The private test copy's front door. Every page, picture and API call there needs its code first, so a price nobody has
 * agreed, or terms no solicitor has read, can't be taken for the real thing. The live copy has no door.
 */
export const frontDoor: MiddlewareHandler<App> = async (c, next) => {
  // Stripe can't type a code. Its messages are signed, and that's checked where they arrive.
  if (!isTestCopy(c.env) || c.req.path === '/api/stripe/webhook') return next();
  const code = plain(c.env.TEST_COPY_CODE);
  const pass = await fingerprint(c.env, 'door', code);
  const cookie = cookieName(c.env, 'door');
  const open = code.length >= 12 && sameText(getCookie(c, cookie) ?? '', pass);
  const isApi = c.req.path.startsWith('/api/');
  if (open && (isApi || c.req.method !== 'POST')) return next();

  for (const [name, value] of Object.entries({ ...PAGE_HEADERS, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' })) c.header(name, value);
  if (isApi) throw new Problem(401, 'locked', 'This is a private test copy. Reload the page, then type its code.');
  if (code.length < 12) return door(c, 503, 'It can’t be opened yet. TEST_COPY_CODE needs at least 12 letters and numbers.');
  if (c.req.method !== 'POST') return door(c, 401);
  if (!open) {
    c.set('db', connect(c.env.DB));
    if (!(await within(c, 'door', callerIp(c), 20, 60))) return door(c, 429, 'Too many tries. Wait an hour, then try again.');
    const tooLong = !(Number(c.req.header('content-length')) <= 1000);
    if (tooLong || !sameText(plain((await c.req.parseBody()).code), code)) return door(c, 403, 'That isn’t the code. Check it, then try again.');
    setCookie(c, cookie, pass, cookieOptions(c.env, (DAYS_OPEN * DAY) / 1000));
  }
  return c.redirect(c.req.url, 303);
};

/** Complete in itself, because the site's own styles and fonts are behind the door too. */
function door(c: Ctx, status: 401 | 403 | 429 | 503, problem = '') {
  const nonce = newToken();
  c.header('content-security-policy', `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`);
  return c.html(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Private test copy</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<main>
<h1>This is a private test copy</h1>
<p>It’s for trying ${brand.name} before it opens. Nothing here is final, so please use made-up details.</p>
${problem ? `<p class="problem" id="problem" role="alert"><strong>${status === 503 ? 'Not ready' : 'Not opened'}.</strong> ${problem}</p>` : ''}
${status === 503 ? '' : `<form method="post">
<label for="code">Code</label>
<p id="where">Whoever sent you here can give you it.</p>
<input id="code" name="code" required autofocus autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="where${problem ? ' problem' : ''}">
<button>Open the test copy</button>
</form>`}
</main>
</body>
</html>`, status);
}

const STYLE = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;align-items:center;padding:1.5rem;background:#0f2c4a;color:#fff;font:400 1.0625rem/1.6 'Public Sans',system-ui,'Segoe UI',Arial,sans-serif}
main{width:100%;max-width:27rem;margin:0 auto}
h1{margin:0 0 .75rem;font:600 2rem/1.15 Besley,Rockwell,Georgia,serif;text-wrap:balance}
p{margin:0;text-wrap:pretty}
form{margin-top:2rem}
label{font-weight:650}
input{display:block;width:100%;margin:.6rem 0 1rem;padding:.7rem .8rem;border:1px solid #7d90a2;border-radius:4px;background:#fff;color:#12263a;font:inherit}
button{padding:.7rem 1.25rem;border:0;border-radius:4px;background:#fff;color:#0f2c4a;font:inherit;font-weight:650;cursor:pointer}
button:hover{background:#dfe8ef}
.problem{margin-top:1.5rem;padding:.75rem 1rem;border-left:4px solid #ab2219;background:#fcebe9;color:#12263a}
:focus-visible{outline:3px solid #ebcb8b;outline-offset:3px}`;
