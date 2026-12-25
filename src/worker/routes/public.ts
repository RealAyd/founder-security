import { Hono } from 'hono';
import { ENQUIRY_KINDS, enquiryInput } from '../../shared/model.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, callerIp } from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import { tellStaff } from './billing.ts';

export const publicRoutes = new Hono<App>()
  .get('/health', async (c) => {
    await c.env.DB.prepare('select 1').first();
    return c.json({ ok: true });
  })
  .post('/enquiries', async (c) => {
    const { website, ...input } = await body(c, enquiryInput);
    await limit(c, 'enquiry', callerIp(c), 6, 60);
    // People never see this field. Whoever filled it in is told it worked, and nothing is saved.
    if (website) return c.json({ ok: true });
    const db = c.get('db');
    await db.insert(t.enquiries).values({ id: newId('enq'), ...input });
    c.executionCtx.waitUntil(tellStaff(c.env, db, 'A new enquiry', `Someone has sent an enquiry: ${ENQUIRY_KINDS[input.kind].toLowerCase()}.`, '/app/staff/enquiries'));
    return c.json({ ok: true });
  });
