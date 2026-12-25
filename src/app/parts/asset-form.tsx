import { z } from 'zod';
import { CATEGORIES } from '../../shared/catalogue/categories.ts';
import { SERVICES } from '../../shared/catalogue/services.ts';
import { assetInput, CRITICALITY, OWNERS, PERSON_KINDS, type PersonKind, STORAGE } from '../../shared/model.ts';
import { useInside } from '../session.tsx';
import { AreaField, ChoiceField, DateField, type Form, optionsOf, SelectField, TextField } from './form.tsx';
import { peopleOptions } from './records.tsx';

const NEW = 'new';
const KINDS = Object.keys(PERSON_KINDS) as [PersonKind, ...PersonKind[]];

/** An account, plus room to name a person who isn't in the app yet, so nobody has to stop halfway to add them first. */
export const assetForm = assetInput.extend({
  ownerPersonId: z.string().nullable().default(null),
  newName: z.string().trim().max(80, 'Keep this under 80 characters.').default(''),
  newKind: z.enum(KINDS).default('developer'),
}).superRefine((v, ctx) => {
  if (v.owner === 'other' && v.ownerPersonId === NEW && !v.newName) ctx.addIssue({ code: 'custom', path: ['newName'], message: 'Enter their name, or the name of their company.' });
});
type AssetForm = Form<z.input<typeof assetForm>>;

export async function saveAsset({ newName, newKind, ...asset }: z.output<typeof assetForm>, change: ReturnType<typeof useInside>['change'], id?: string): Promise<string> {
  let ownerPersonId = asset.owner === 'other' ? asset.ownerPersonId : null;
  if (ownerPersonId === NEW) ownerPersonId = await change('POST', '/people', { name: newName, kind: newKind });
  const body = { ...asset, ownerPersonId };
  return id ? change('PUT', `/assets/${id}`, body) : change('POST', '/assets', body);
}

export function AssetQuestions({ form }: { form: AssetForm }) {
  const { ws } = useInside();
  const { owner, ownerPersonId } = form.values;
  return (
    <>
      <ChoiceField form={form} name="owner" label="Whose account is it?" options={[
        ['business', OWNERS.business, 'It’s in the company’s name, or uses a company email address'], ['founder', OWNERS.founder, 'It’s in your own name, or a co-founder’s'],
        ['other', OWNERS.other, 'A developer, an agency, a friend, or someone who has left'], ['unknown', OWNERS.unknown],
      ]} />
      {owner === 'other' && (
        <div className="inset">
          <SelectField form={form} name="ownerPersonId" label="Who?" empty="Choose someone" options={[...peopleOptions(ws, ownerPersonId), [NEW, 'Someone who isn’t listed']]} />
          {ownerPersonId === NEW && <div className="pair"><TextField form={form} name="newName" label="Their name" /><SelectField form={form} name="newKind" label="They’re a" options={optionsOf(PERSON_KINDS)} /></div>}
        </div>
      )}
      <ChoiceField inline form={form} name="twoStep" label="Is two-step sign-in on?" hint="A second check after the password, such as a passkey or a code from an app." options={[['on', 'Yes'], ['off', 'No'], ['unknown', 'Not sure'], ['not_offered', 'They don’t offer it']]} />
      <ChoiceField inline form={form} name="recovery" label="If you were locked out, could you get back in?" hint="For example, with recovery codes you’ve saved, or a second administrator." options={[['ready', 'Yes'], ['not_ready', 'No'], ['unknown', 'Not sure']]} />
      <ChoiceField form={form} name="storage" label="Where is the sign-in kept?" options={optionsOf(STORAGE)} />
    </>
  );
}

/** Everything the register holds about one account. */
export function AssetFields({ form }: { form: AssetForm }) {
  const { ws } = useInside();
  return (
    <>
      <TextField form={form} name="name" label="Name" hint="What you’d call it if somebody asked. For example, “Main website domain”." />
      <div className="pair">
        <SelectField form={form} name="serviceId" label="Service" empty="Not on our list" options={[...SERVICES].sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.id, s.name])} />
        <SelectField form={form} name="category" label="Kind" options={optionsOf(CATEGORIES)} />
      </div>
      <AssetQuestions form={form} />
      <ChoiceField inline form={form} name="criticality" label="How important is it?" hint="Essential means the business stops without it." options={optionsOf(CRITICALITY).map(([k, label]) => [k, label.split(':')[0]!])} />
      <DateField form={form} name="renewsOn" label="Renews on" />
      <div className="pair">
        <SelectField form={form} name="responsiblePersonId" label="Who looks after it?" empty="Nobody yet" options={peopleOptions(ws, form.values.responsiblePersonId)} />
        {ws.projects.length > 0 && <SelectField form={form} name="projectId" label="Project" empty="None" options={ws.projects.map((p) => [p.id, p.name])} />}
      </div>
      <TextField form={form} name="recoveryContact" label="Recovery contact" hint="The email address or person the provider would contact if you were locked out. Not a code." />
      <AreaField form={form} name="notes" label="Notes" hint="Where to find things, what it’s for. Never a password, key or code." />
    </>
  );
}
