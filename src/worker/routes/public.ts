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
    // Counted before it's read, so that sending rubbish has a limit too.
    await limit(c, 'enquiry', callerIp(c), 10, 60);
    const { website, ...input } = await body(c, enquiryInput);
    // People never see this field. Whoever filled it in is told it worked, and nothing is saved.
    if (website) return c.json({ ok: true });
    await c.get('db').insert(t.enquiries).values({ id: newId('enq'), ...input });
    await tellStaff(c, ['support'], 'A new enquiry', `Someone has sent an enquiry: ${ENQUIRY_KINDS[input.kind].toLowerCase()}.`, '/app/staff/enquiries');
    return c.json({ ok: true });
  });
