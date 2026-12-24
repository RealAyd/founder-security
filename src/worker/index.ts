import { Hono } from 'hono';
const app = new Hono<{ Bindings: Env }>();
app.get('/api/health', async (c) => c.json({ ok: true, db: await c.env.DB.prepare('select 1 as one').first() }));
app.get('/app/*', (c) => c.env.ASSETS.fetch(new URL('/app-shell', c.req.url)));
export default { fetch: app.fetch, async scheduled() {} } satisfies ExportedHandler<Env>;
