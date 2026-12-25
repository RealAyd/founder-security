import { serviceById } from './catalogue/services.ts';
import type { Person, Workspace } from './model.ts';

export type StepPlan = { key: string; title: string; detail: string; assetId: string | null };

/**
 * Builds a leaving checklist from what is recorded about one person.
 * Keys starting "remove:", "transfer:" and "replace:" name the record that a
 * confirmed step updates.
 */
export function planOffboarding(person: Person, ws: Pick<Workspace, 'assets' | 'access' | 'credentials' | 'projects'>): StepPlan[] {
  const first = person.name.split(' ')[0]!;
  const active = ws.access.filter((a) => a.personId === person.id && a.status === 'active');
  const reachable = new Set([...active.map((a) => a.assetId), ...ws.assets.filter((a) => a.ownerPersonId === person.id).map((a) => a.id)]);
  const asset = (id: string) => ws.assets.find((a) => a.id === id);
  const steps: StepPlan[] = [
    { key: 'date', assetId: null, title: `Confirm ${first}’s last day in writing`, detail: 'Agree the date, what will be handed over and who takes on their work.' },
    { key: 'list', assetId: null, title: `Check this list of services is complete`, detail: `Ask ${first} what else they can reach. Look at your email for old invitations and at your card statement for services you had forgotten.` },
  ];

  for (const a of ws.assets.filter((x) => x.ownerPersonId === person.id && x.owner === 'other')) {
    const t = serviceById(a.serviceId)?.transfer;
    steps.push({ key: `transfer:${a.id}`, assetId: a.id, title: `Transfer ${a.name} to the business`, detail: `Do this before ${first} leaves. ${t ? `The provider has official transfer steps.${t.note ? ` ${t.note}` : ''}` : 'Ask the provider how to change the owner.'}` });
  }
  for (const a of active) {
    const item = asset(a.assetId);
    if (!item) continue;
    const people = serviceById(item.serviceId)?.people;
    steps.push({ key: `remove:${a.id}`, assetId: item.id, title: `Remove ${first} from ${item.name}`, detail: people?.note ?? `Open the team settings, remove ${first}, then reload the page to check they have gone.` });
  }
  // Even one that is stored properly: somebody who could open the account could have copied it.
  for (const c of ws.credentials.filter((x) => x.assetId && reachable.has(x.assetId))) {
    steps.push({ key: `replace:${c.id}`, assetId: c.assetId, title: `Replace ${c.label}`, detail: 'Create a new one at the provider, switch your application to it, check everything works, then cancel the old one.' });
  }
  steps.push({ key: 'shared', assetId: null, title: `Replace any other shared password or key ${first} knew`, detail: 'Think about the Wi-Fi, social accounts, server access and anything sent by message. Removing a person does not change a password they remember.' });

  if (ws.assets.some((a) => a.category === 'code' || a.category === 'builder')) {
    steps.push({ key: 'code', assetId: null, title: 'Confirm the business holds the latest source code', detail: 'Check the most recent work is in your own account, including anything that was only on their laptop.' });
  }
  if (ws.assets.some((a) => ['hosting', 'builder', 'database'].includes(a.category))) {
    steps.push({ key: 'running', assetId: null, title: 'Check the application still works', detail: 'Open it as a customer, sign in, and make a small change to be sure hosting and the database are healthy.' });
  }
  steps.push({ key: 'devices', assetId: null, title: `Get back equipment and confirm copies of data are deleted`, detail: `Ask ${first} to confirm in writing that they have deleted customer data, code and passwords from their own devices.` });
  return steps;
}
