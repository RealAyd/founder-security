import { Hono } from 'hono';
import { ENQUIRY_KINDS, enquiryInput } from '../../shared/model.ts';
import { companyInput, type CompanyReply } from '../../shared/personal/types.ts';
import * as t from '../db/schema.ts';
import { newId } from '../lib/crypto.ts';
import { type App, body, callerIp } from '../lib/http.ts';
import { limit, within } from '../lib/limits.ts';
import { findCompanies, haveList, refreshList } from '../personal/list.ts';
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
  })
  // Asked for with a form and not in the address, so what somebody was looking for isn't written down anywhere on the way.
  .post('/hacked-companies', async (c) => {
    await limit(c, 'companies', callerIp(c), 120, 60);
    const { company } = await body(c, companyInput);
    // A new copy of the service hasn't got the list yet. Whoever asks first waits a few seconds for it.
    let ready = await haveList(c.get('db'));
    if (!ready && await within(c, 'fill-companies', 'everybody', 1, 2)) ready = await refreshList(c.env) !== 'couldnt';
    return c.json({ ready, companies: await findCompanies(c.get('db'), company) } satisfies CompanyReply);
  });
