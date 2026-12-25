import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { routePath } from 'hono/route';
import { PAGE_HEADERS } from '../shared/headers.ts';
import { everyMorning } from './daily.ts';
import type { AppEnv } from './env.ts';
import { frontDoor } from './lib/door.ts';
import { type App, encrypted, member, openDatabase, Problem, sameOriginOnly, securityHeaders, signedIn } from './lib/http.ts';
import { steady } from './lib/limits.ts';
import { everyMinute } from './minute.ts';
import { account, business, invitations, newBusiness } from './routes/account.ts';
import { approvals } from './routes/approvals.ts';
import { assistant } from './routes/assistant.ts';
import { auth, identity } from './routes/auth.ts';
import { billing, stripeWebhook } from './routes/billing.ts';
import { findings, requests } from './routes/help.ts';
import { personal } from './routes/personal.ts';
import { publicRoutes } from './routes/public.ts';
import { register } from './routes/register.ts';
import { staffRoutes } from './routes/staff.ts';
import { askOwner, taskRoutes } from './routes/tasks.ts';
import { invites, members, offboardings, offboardingStart, reviews } from './routes/team.ts';
import { websiteCheck } from './routes/website-check.ts';
import { problems, websites } from './routes/websites.ts';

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
  .route('/websites', websites)
  .route('/problems', problems)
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
  .route('/website-check', websiteCheck)
  .route('/auth', auth)
  .route('/me/security', identity)
  .route('/me/personal', personal)
  .route('/me', account)
  .route('/invitations', invitations)
  .route('/businesses', newBusiness)
  .route('/b/:bid', inside)
  .route('/staff', staffRoutes);

export const app = new Hono<App>()
  .use(encrypted, frontDoor)
  .route('/api', api)
  // Cloudflare hands out the live copy's pages by itself, so only an address without a page gets here. On the test copy they all do, so nobody can walk round the door.
  .notFound(async (c) => {
    if (/^\/api(\/|$)/.test(c.req.path)) return c.json({ error: { code: 'not_found', message: 'There is nothing here.' } }, 404);
    const found = await c.env.ASSETS.fetch(c.req.raw);
    return found.status === 404 ? handOver(c, '/404', { status: 404 }) : found;
  })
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

type Asked = { env: AppEnv; req: { url: string } };

/** Hands over one of our own pages that a browser must never keep. If one kept "not found" for a file that a release was about to add, it would stay broken. */
async function handOver(c: Asked, name: string, { status, headers }: { status?: number; headers?: Record<string, string> } = {}) {
  const page = await c.env.ASSETS.fetch(new URL(name, c.req.url));
  return new Response(page.body, { status: status ?? page.status, headers: { ...PAGE_HEADERS, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...headers } });
}

/** The customer app is one page. Its address can hold a record id, so it isn't passed on to other sites. */
const serveApp = (c: Asked) => handOver(c, '/app-shell', { headers: { 'referrer-policy': 'no-referrer' } });
app.get('/app', serveApp).get('/app/*', serveApp);

export default {
  fetch: app.fetch,
  /** Two timetables: anything that looks outside takes its turn every minute, and everything else happens each morning. */
  async scheduled(event, env) {
    await (event.cron === '* * * * *' ? everyMinute(env, event.scheduledTime) : everyMorning(env));
  },
} satisfies ExportedHandler<AppEnv>;
