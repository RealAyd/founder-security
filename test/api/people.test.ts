import { describe, expect, it } from 'vitest';
import { founder, must, rows } from './world.ts';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function team() {
  const owner = await founder();
  const { browser: b, at } = owner;
  const id = async (path: string, body: unknown) => (await must(b.post(`${at}${path}`, body))).data.id as string;
  const sam = await id('/people', { name: 'Sam', kind: 'developer' });
  const host = await id('/assets', { name: 'Hosting', category: 'hosting', owner: 'other', ownerPersonId: sam, twoStep: 'on', recovery: 'ready', storage: 'vault' });
  const code = await id('/assets', { name: 'GitHub', category: 'code', serviceId: 'github', owner: 'business', twoStep: 'on', recovery: 'ready', storage: 'vault' });
  const hostAccess = await id('/access', { personId: sam, assetId: host, level: 'owner' });
  const codeAccess = await id('/access', { personId: sam, assetId: code, level: 'admin' });
  const key = await id('/credentials', { label: 'Deploy key', kind: 'api_key', action: 'leave', assetId: host });
  return { ...owner, sam, host, code, hostAccess, codeAccess, key };
}

describe('reviewing access', () => {
  it('keeps a decision to remove access separate from having removed it', async () => {
    const { browser: b, at, workspace, sam, hostAccess, codeAccess } = await team();
    await must(b.post(`${at}/people/${sam}/review`, { decisions: [{ accessId: hostAccess, decision: 'remove', note: 'Project finished' }, { accessId: codeAccess, decision: 'reduce' }] }));
    let ws = await workspace();
    expect(ws.decisions.map((d) => d.decision).toSorted()).toEqual(['reduce', 'remove']);
    expect(ws.access.find((a) => a.id === hostAccess)!.status).toBe('active');
    const task = ws.tasks.find((t) => t.ruleKey === `access:${hostAccess}:expired`)!;
    expect(task.title).toBe('Remove Sam’s access to Hosting');
    expect(task.why).toMatch(/^You decided on .* that they no longer need it\.$/);
    expect(ws.tasks.some((t) => t.kind === 'manual' && t.title === 'Reduce Sam’s access to GitHub')).toBe(true);
    await must(b.post(`${at}/tasks/${task.id}/done`));
    ws = await workspace();
    expect(ws.access.find((a) => a.id === hostAccess)!.status).toBe('removed');
    expect(ws.people.find((p) => p.id === sam)!.reviewedAt).toBeTruthy();
  });
});

describe('deleting somebody added by mistake', () => {
  it('takes their open tasks and past decisions as well, and keeps only the record', async () => {
    const { browser: b, at, bid, workspace, sam, hostAccess, codeAccess } = await team();
    await must(b.post(`${at}/people/${sam}/review`, { decisions: [{ accessId: hostAccess, decision: 'remove', note: 'Project finished' }, { accessId: codeAccess, decision: 'reduce' }] }));
    expect((await workspace()).tasks.some((t) => t.title.includes('Sam’s'))).toBe(true);
    await must(b.del(`${at}/people/${sam}`));
    const ws = await workspace();
    expect(ws.tasks.filter((t) => t.status !== 'done' && `${t.title} ${t.why}`.includes('Sam'))).toEqual([]);
    expect(ws.decisions).toEqual([]);
    for (const table of ['tasks', 'access_decisions', 'asset_access', 'invites']) expect(await rows(`select 1 from ${table} where business_id = ? and person_id = ?`, bid, sam), table).toEqual([]);
    expect((await must(b.get(`${at}/record`))).data.entries[0]).toMatchObject({ action: 'person.delete', subject: 'Sam' });
  });
});

describe('someone leaving', () => {
  it('builds a checklist from what they can reach, and finishes only when every step is settled', async () => {
    const { browser: b, at, workspace, sam, host, hostAccess, key } = await team();
    for (const endsOn of ['2026-99-99', '2026-02-30', 'soon']) expect((await b.post(`${at}/people/${sam}/offboarding`, { endsOn })).status, endsOn).toBe(422);
    const id = (await must(b.post(`${at}/people/${sam}/offboarding`, { endsOn: day(7) }))).data.id;
    expect((await b.post(`${at}/people/${sam}/offboarding`, { endsOn: day(7) })).data.error.code).toBe('already_started');
    let ws = await workspace();
    expect(ws.people.find((p) => p.id === sam)!.status).toBe('leaving');
    const steps = ws.offboardings[0]!.steps;
    const step = (start: string) => steps.find((s) => s.key.startsWith(start))!;
    expect(step(`remove:${hostAccess}`)).toBeTruthy();
    expect(step(`transfer:${host}`)).toBeTruthy();
    expect(step(`replace:${key}`)).toBeTruthy();
    const set = (s: { id: string }, body: unknown) => b.patch(`${at}/offboardings/${id}/steps/${s.id}`, body);

    // Asking for something is not the same as it being done.
    await must(set(step(`transfer:${host}`), { status: 'awaiting', note: 'Asked Sam on Monday' }));
    expect((await workspace()).assets.find((a) => a.id === host)!.owner).toBe('other');
    await must(set(step(`transfer:${host}`), { status: 'confirmed' }));
    ws = await workspace();
    expect(ws.assets.find((a) => a.id === host)).toMatchObject({ owner: 'business', ownerPersonId: null });
    expect(ws.offboardings[0]!.steps.find((s) => s.id === step(`transfer:${host}`).id)).toMatchObject({ status: 'confirmed', doneBy: 'Ngozi' });
    await must(set(step(`transfer:${host}`), { status: 'todo' }));
    expect((await workspace()).assets.find((a) => a.id === host)!.owner).toBe('other');

    expect((await b.post(`${at}/offboardings/${id}/complete`)).data.error.code).toBe('steps_left');
    expect((await set(step(`replace:${key}`), { status: 'not_needed' })).status).toBe(422);
    for (const s of steps) await must(set(s, { status: 'confirmed' }));
    ws = await workspace();
    expect(ws.access.filter((a) => a.personId === sam && a.status === 'active')).toEqual([]);
    expect(Object.keys(ws.credentials[0]!.stages).toSorted()).toEqual(['replaced', 'revoked', 'stored', 'verified']);
    await must(b.post(`${at}/offboardings/${id}/complete`));
    ws = await workspace();
    expect(ws.people.find((p) => p.id === sam)!.status).toBe('left');
    expect((await set(step(`replace:${key}`), { status: 'todo' })).data.error.code).toBe('finished');
    expect(ws.tasks.find((t) => t.ruleKey === `offboarding:${id}`)!.status).toBe('done');
  });

  it('will not finish while access is still recorded', async () => {
    const { browser: b, at, workspace, sam, code } = await team();
    const id = (await must(b.post(`${at}/people/${sam}/offboarding`, { endsOn: day(1) }))).data.id;
    for (const s of (await workspace()).offboardings[0]!.steps) await must(b.patch(`${at}/offboardings/${id}/steps/${s.id}`, { status: 'confirmed' }));
    await must(b.post(`${at}/access`, { personId: sam, assetId: code, level: 'member' }));
    expect((await b.post(`${at}/offboardings/${id}/complete`)).data.error.code).toBe('access_left');
  });

  it('can be cancelled if they stay', async () => {
    const { browser: b, at, workspace, sam } = await team();
    const id = (await must(b.post(`${at}/people/${sam}/offboarding`, { endsOn: day(1) }))).data.id;
    await must(b.del(`${at}/offboardings/${id}`));
    const ws = await workspace();
    expect(ws.offboardings).toEqual([]);
    expect(ws.people.find((p) => p.id === sam)).toMatchObject({ status: 'active', endsOn: null });
  });
});
