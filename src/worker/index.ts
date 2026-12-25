import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { routePath } from 'hono/route';
import { PAGE_HEADERS } from '../shared/headers.ts';
import { everyMorning } from './daily.ts';
import { type AppEnv, isTestCopy } from './env.ts';
import { frontDoor } from './lib/door.ts';
import { type App, member, openDatabase, Problem, sameOriginOnly, securityHeaders, signedIn } from './lib/http.ts';
import { steady } from './lib/limits.ts';
import { account, business, invitations, newBusiness } from './routes/account.ts';
import { approvals } from './routes/approvals.ts';
import { assistant } from './routes/assistant.ts';
import { auth, identity } from './routes/auth.ts';
import { billing, stripeWebhook } from './routes/billing.ts';
import { findings, requests } from './routes/help.ts';
import { publicRoutes } from './routes/public.ts';
import { register } from './routes/register.ts';
import { staffRoutes } from './routes/staff.ts';
import { askOwner, taskRoutes } from './routes/tasks.ts';
import { invites, members, offboardings, offboardingStart, reviews } from './routes/team.ts';

/** Everything about one business. Nothing below runs until `member` has checked that the caller belongs to it. */
const inside = new Hono<App>()
  .use(signedIn, member, steady)
  .route('/tasks', taskRoutes)
  .route('/assets/:id/ask', askOwner)
  .route('/people', reviews)
  .route('/people', offboardingStart)
  .route('/offboardings', offboardings)
  .route('/invites', invites)
  .route('/members', members)
  .route('/approvals', approvals)
  .route('/requests', requests)
  .route('/findings', findings)
  .route('/orders', billing)
  .route('/assistant', assistant)
  .route('/', business)
  .route('/', register);

/** More than the longest list anybody would paste in. Anything over this is turned away without being read to the end. */
const notTooLong = bodyLimit({ maxSize: 600_000, onError: () => { throw new Problem(413, 'too_large', 'That’s too much to send in one go.'); } });

const api = new Hono<App>()
  .use(securityHeaders, openDatabase, notTooLong)
  // Stripe is not a browser, so it is the one caller that does not come from our own pages.
  .route('/stripe/webhook', stripeWebhook)
  .use(sameOriginOnly)
  .route('/', publicRoutes)
  .route('/auth', auth)
  .route('/me/security', identity)
  .route('/me', account)
  .route('/invitations', invitations)
  .route('/businesses', newBusiness)
  .route('/b/:bid', inside)
  .route('/staff', staffRoutes);

export const app = new Hono<App>()
  .use(frontDoor)
  .route('/api', api)
  // Cloudflare hands out the live copy's pages by itself. On the test copy they come through here, so nobody can walk round the door.
  .notFound((c) => (isTestCopy(c.env) && !c.req.path.startsWith('/api/') ? c.env.ASSETS.fetch(c.req.raw) : c.json({ error: { code: 'not_found', message: 'There is nothing here.' } }, 404)))
  .onError((error, c) => {
    if (error instanceof Problem) return c.json({ error: { code: error.code, message: error.message, ...error.extra } }, error.status);
    // The person gets a reference and the log gets the cause. A database error can quote what somebody typed
    // after its first line, so only the first line is kept and the message is cut out of the trace.
    const ref = crypto.randomUUID().slice(0, 8);
    const firstLine = (e: unknown) => (e instanceof Error ? e.message.split('\n')[0] : undefined);
    const trace = (error.stack ?? '').replace(error.message, () => '').split('\n').slice(1, 6).map((l) => l.trim());
    console.error(JSON.stringify({ event: 'error', ref, method: c.req.method, route: routePath(c), name: error.name, message: firstLine(error), cause: firstLine(error.cause), trace }));
    return c.json({ error: { code: 'unexpected', message: `Something went wrong on our side. Nothing was changed. If it keeps happening, tell us this reference: ${ref}.` } }, 500);
  });

/** The customer app is one page. Its address can hold a record id, so it is never cached or passed on to other sites. */
async function serveApp(c: { env: AppEnv; req: { url: string } }) {
  const page = await c.env.ASSETS.fetch(new URL('/app-shell', c.req.url));
  const headers = new Headers({ ...PAGE_HEADERS, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' });
  return new Response(page.body, { status: page.status, headers });
}
app.get('/app', serveApp).get('/app/*', serveApp);

export default {
  fetch: app.fetch,
  async scheduled(_event, env) {
    await everyMorning(env);
  },
} satisfies ExportedHandler<AppEnv>;
