import { z } from 'zod';
import { formatDay } from '../../shared/dates.ts';
import { type Access, ACCESS_LEVELS, accessInput } from '../../shared/model.ts';
import { useInside } from '../session.tsx';
import { AskFirst } from './dialog.tsx';
import { DateField, FormBox, optionsOf, SelectField, useForm } from './form.tsx';
import { assetOptions, DialogButton, nameOf, peopleOptions } from './records.tsx';

const accessForm = accessInput.extend({ personId: z.string({ error: 'Choose a person.' }).min(1, 'Choose a person.'), assetId: z.string({ error: 'Choose an account.' }).min(1, 'Choose an account.') });
const LEVELS = optionsOf(ACCESS_LEVELS);
const ENDS = 'Leave empty if it’s open-ended. You’ll get a task on the day it runs out.';

/** Records that a person can get into an account. The person or the account is already known, depending on the page. */
export function AccessForm({ personId, assetId, close }: { personId?: string; assetId?: string; close: () => void }) {
  const { ws, change } = useInside();
  const taken = new Set(ws.access.filter((a) => a.status === 'active' && (personId ? a.personId === personId : a.assetId === assetId)).map((a) => (personId ? a.assetId : a.personId)));
  const left = (list: readonly (readonly [string, string])[]) => list.filter(([id]) => !taken.has(id));
  const form = useForm(accessForm, { personId: personId ?? '', assetId: assetId ?? '', level: 'member', endsOn: null }, async (v) => { await change('POST', '/access', v); close(); }, 'Access recorded');
  return (
    <FormBox form={form} button="Record access" cancel={close}>
      <p>This records what’s true at the provider. It doesn’t give anybody access.</p>
      {!personId && <SelectField form={form} name="personId" label="Who?" empty="Choose someone" options={left(peopleOptions(ws))} />}
      {!assetId && <SelectField form={form} name="assetId" label="Which account?" empty="Choose an account" options={left(assetOptions(ws))} />}
      <SelectField form={form} name="level" label="What level?" options={LEVELS} />
      <DateField form={form} name="endsOn" label="Until" hint={ENDS} />
    </FormBox>
  );
}

function ChangeAccess({ entry, close }: { entry: Access; close: () => void }) {
  const { change } = useInside();
  const form = useForm(accessInput.pick({ level: true, endsOn: true }), { level: entry.level, endsOn: entry.endsOn }, async (v) => { await change('PATCH', `/access/${entry.id}`, v); close(); }, 'Access updated');
  return (
    <FormBox form={form} button="Save" cancel={close}>
      <SelectField form={form} name="level" label="Level" options={LEVELS} />
      <DateField form={form} name="endsOn" label="Until" hint={ENDS} />
    </FormBox>
  );
}

export const until = (a: Access, today: string) => (!a.endsOn ? 'No end date' : a.endsOn < today ? `Should have ended ${formatDay(a.endsOn, 'short')}` : `Until ${formatDay(a.endsOn, 'short')}`);

export function AccessButtons({ entry }: { entry: Access }) {
  const { ws, change } = useInside();
  const [person, asset] = [nameOf(entry.personId, ws.people, 'this person'), nameOf(entry.assetId, ws.assets, 'this account')];
  return (
    <div className="row">
      <DialogButton look="link" label={<>Change<span className="sr"> {person}’s access to {asset}</span></>} title={`${person} and ${asset}`}>{(close) => <ChangeAccess entry={entry} close={close} />}</DialogButton>
      <AskFirst label={<>Removed<span className="sr">, {person} no longer has access to {asset}</span></>} title={`Has ${person} been removed from ${asset}?`} confirm="Yes, they’ve been removed" done="Recorded as removed" work={() => change('POST', `/access/${entry.id}/removed`)}>
        <p>Only say yes once you’ve removed them in {asset} itself and checked they’ve gone from its list of people. We can’t do that for you.</p>
      </AskFirst>
    </div>
  );
}
