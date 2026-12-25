import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { assistantView } from '../../shared/assistant.ts';
import { dayOf } from '../../shared/dates.ts';
import { ASSISTANT_DAILY } from '../../shared/plans.ts';
import * as t from '../db/schema.ts';
import { features } from '../env.ts';
import { askGuide } from '../lib/guide.ts';
import { type App, body, Problem, readers } from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import { load } from '../lib/write.ts';

const question = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(6000) })).min(1).max(12)
    .refine((m) => m.every((x, i) => x.role === (i % 2 ? 'assistant' : 'user')) && m.length % 2 === 1, 'Ask a question.')
    .refine((m) => m.every((x) => x.role === 'assistant' || x.text.length <= 2000), 'Keep your question under 2,000 characters.'),
});

export const assistant = new Hono<App>().use(readers).post('/', async (c) => {
  if (!features(c.env).assistant) throw new Problem(503, 'assistant_off', 'Free-text questions aren’t switched on yet. The questions on this page still work.');
  // Each question costs money. The daily limit for a business is below. This one is for a person who belongs to many of them.
  await limit(c, 'assistant', c.get('user').id, 12, 5);
  await limit(c, 'assistant-day', c.get('user').id, 100, 24 * 60);
  // Anything that looks like a password or key is refused here, before it could be sent anywhere.
  const { messages } = await body(c, question);

  const db = c.get('db');
  const { id: businessId, plan } = c.get('business');
  const today = dayOf();
  const [used] = await db.insert(t.assistantUsage).values({ businessId, day: today, asked: 1 })
    .onConflictDoUpdate({ target: [t.assistantUsage.businessId, t.assistantUsage.day], set: { asked: sql`${t.assistantUsage.asked} + 1` } }).returning();
  const allowed = ASSISTANT_DAILY[plan];
  if ((used?.asked ?? 0) > allowed) throw new Problem(429, 'assistant_limit', `You have asked today’s ${allowed} questions. More tomorrow. The questions on this page always work.`);

  const ws = await load(c);
  const { lines, refs } = assistantView(ws, today, ws.business.assistantServices);
  const { events, stop } = askGuide(c.env, lines, messages);

  const encoder = new TextEncoder();
  const line = (value: unknown) => encoder.encode(`${JSON.stringify(value)}\n`);
  const reply = new ReadableStream<Uint8Array>({
    start: (controller) => controller.enqueue(line({ type: 'refs', refs })),
    async pull(controller) {
      const next = await events.next();
      if (next.done) controller.close(); else controller.enqueue(line(next.value));
    },
    // Closing the page stops the answer, so nothing is spent on a reply nobody will read.
    cancel: stop,
  });
  return c.body(reply, 200, { 'content-type': 'application/x-ndjson; charset=utf-8' });
});
