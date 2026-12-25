import { Hono } from 'hono';
import { websiteProofInput, websiteStepInput } from '../../shared/watch/inputs.ts';
import { type App, body, callerIp } from '../lib/http.ts';
import { limit } from '../lib/limits.ts';
import { Outside } from '../watch/outside.ts';
import { findProof, proofCode } from '../watch/proof.ts';
import { notOurselves, refusal, refuseTypingMistake, runStep, seal, unseal } from '../watch/run.ts';
import { siteFor } from '../watch/site.ts';

/**
 * The free website check, for people without an account. Nothing about the website is kept: each step is
 * asked for on its own, and the answer goes back to the visitor's browser, which remembers it.
 */
export const websiteCheck = new Hono<App>()
  .post('/', async (c) => {
    await limit(c, 'website-check', callerIp(c), 150, 60);
    // The signed notes from an earlier step hold a public key, which would look like a secret one. Nothing here is saved.
    const { address: host, step, visitor, sealed } = await body(c, websiteStepInput, { mayContainCodes: true });
    notOurselves(c.env, host);
    // However many people ask, one website never hears from us more than this.
    await limit(c, 'website-checked', host, 120, 60);
    const code = await proofCode(c.env, host, visitor);
    const ran = await runStep(c.env, { host, step, code, leads: sealed ? await unseal(c.env, host, sealed) : null, salt: visitor });
    if ('refused' in ran) throw refusal(ran.refused);
    refuseTypingMistake(host, ran.result);
    const { leads, ...result } = ran.result;
    const { domain, borrowed } = siteFor(host)!;
    return c.json({ host, domain, borrowed: Boolean(borrowed), code, proof: ran.proof, result, sealed: leads ? await seal(c.env, host, leads) : null });
  })
  .post('/proof', async (c) => {
    await limit(c, 'website-proof', callerIp(c), 60, 60);
    const { address: host, visitor } = await body(c, websiteProofInput, { mayContainCodes: true });
    notOurselves(c.env, host);
    await limit(c, 'website-proved', host, 60, 60);
    const place = siteFor(host);
    if (!place) throw refusal('not_a_website');
    const { proof, clue } = await findProof(new Outside(c.env), place, await proofCode(c.env, host, visitor));
    return c.json({ proof, clue });
  });
