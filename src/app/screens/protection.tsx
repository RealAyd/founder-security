import { Link, useNavigate, useParams } from 'react-router';
import { serviceById } from '../../shared/catalogue/services.ts';
import { plural } from '../../shared/dates.ts';
import { type Asset, assetInput, RECOVERY, TWO_STEP } from '../../shared/model.ts';
import { byImportance, protectionAdvice } from '../../shared/protection.ts';
import { StatusLabel } from '../../ui/icons.tsx';
import { RECOVERY_TONE, TWO_STEP_TONE } from '../../ui/tones.ts';
import { AccessForm } from '../parts/access.tsx';
import { ChoiceField, FormBox, useForm } from '../parts/form.tsx';
import { Away, Empty, Go, NotThere, Page, Sect } from '../parts/page.tsx';
import { bodyOf, DialogButton, nameOf } from '../parts/records.tsx';
import { useInside } from '../session.tsx';

export function Protection() {
  const { ws, can } = useInside();
  const accounts = byImportance(ws.assets);
  const on = accounts.filter((a) => a.twoStep === 'on').length;
  return (
    <Page title="Account protection" intro={<p>{accounts.length ? `Two-step sign-in is on for ${on} of your ${plural(accounts.length, 'account')}. ` : ''}Start with your main email account. Whoever can read it can reset the password on almost everything else.</p>}>
      {accounts.length ? (
        <table className="cells">
          <thead><tr><th scope="col">Account</th><th scope="col">Two-step sign-in</th><th scope="col">Getting back in</th><th scope="col">What to do next</th></tr></thead>
          <tbody>{accounts.map((a) => {
            const advice = protectionAdvice(a, ws);
            return (
              <tr key={a.id}>
                <th scope="row"><Link to={`/app/protection/${a.id}`}>{a.name}</Link></th>
                <td data-label="Two-step sign-in"><StatusLabel tone={TWO_STEP_TONE[a.twoStep]}>{TWO_STEP[a.twoStep]}</StatusLabel></td>
                <td data-label="Getting back in"><StatusLabel tone={RECOVERY_TONE[a.recovery]}>{RECOVERY[a.recovery]}</StatusLabel></td>
                <td data-label="What to do next">{advice.tone === 'good' ? <span className="quiet">{advice.action}</span> : advice.action}</td>
              </tr>
            );
          })}</tbody>
        </table>
      ) : <Empty title="Add your accounts first" action={can.manage && <Go to="/app/accounts/add">Choose your services</Go>}>We’ll then show how each one is protected, what to do next, and the provider’s own instructions for doing it.</Empty>}
      <Sect title="Which kind to choose" note="Best first. We don’t make any of these, and you never type one of their codes here.">
        <dl className="pairs">
          <div><dt>Passkey</dt><dd>Your phone or laptop checks your face, fingerprint or PIN, then signs you in. It only works on the real website, so a fake page can’t steal it.</dd></div>
          <div><dt>Security key</dt><dd>A small device you plug in or tap. Just as strong as a passkey, and useful for the accounts that matter most. Buy two and keep one somewhere else.</dd></div>
          <div><dt>Authenticator app</dt><dd>A code on your phone that changes every 30 seconds. Offered almost everywhere. Set it up on a second device too, or save the recovery codes.</dd></div>
          <div><dt>Text message</dt><dd>Better than nothing. Phone numbers can be taken over, so use it only where there’s no other choice.</dd></div>
        </dl>
      </Sect>
    </Page>
  );
}

/* ---------- Setting one account up ---------- */

export function ProtectOne() {
  const { ws, can } = useInside();
  const { id } = useParams();
  const a = ws.assets.find((x) => x.id === id);
  if (!a) return <NotThere what="That account" back="/app/protection" />;
  const service = serviceById(a.serviceId);
  const others = ws.access.filter((x) => x.assetId === a.id && x.status === 'active');
  const admins = others.filter((x) => x.level !== 'member');
  const name = service?.name ?? a.name;
  return (
    <Page title={`Protect ${a.name}`} own back={{ to: '/app/protection', label: 'Account protection' }}
      intro={<p>You do this in {name} itself. Come back here when you’ve finished, and record how it went.</p>}>
      <Sect title="Two-step sign-in">
        <ol className="steps">
          <li>{service?.secure ? <><Away href={service.secure.url}>Open {name}’s own instructions</Away>{service.secure.note && <span className="under">{service.secure.note}</span>}</> : <>Sign in to {a.name} and look for “Security”, “Sign-in” or “Two-factor authentication” in its settings.</>}</li>
          <li>{service?.passkey ? 'Add a passkey. It’s quicker than a code, and it can’t be tricked out of you.' : 'Choose an authenticator app if there’s a choice. Use text messages only if there’s nothing else.'}</li>
          <li>Save the recovery codes in your password manager, or print them and lock them away. Not on the phone you’d lose.{service?.recovery && <span className="under">{service.recovery.note} <Away href={service.recovery.url}>How {name} lets you back in</Away></span>}</li>
          <li>Check the recovery email address and phone number are yours, and still work.</li>
          <li>Sign out, then sign back in, to be sure it works.</li>
        </ol>
      </Sect>
      <Sect title="A second person" note="If you’re the only one who can get in, losing your phone could stop the business.">
        <p>{admins.length ? `${admins.map((x) => nameOf(x.personId, ws.people)).join(', ')} ${admins.length === 1 ? 'is' : 'are'} recorded as able to manage this account.` : 'Nobody is recorded as an owner or administrator of this account yet.'}{others.length > 1 && ' Ask everyone who can get in to turn on two-step sign-in too.'}</p>
        {service?.people && <p><Away href={service.people.url}>How to add and remove people in {name}</Away>{service.people.note && <span className="under">{service.people.note}</span>}</p>}
        {can.manage && <div className="row"><DialogButton small label="Record who can get in" title={`Who can get into ${a.name}?`}>{(close) => <AccessForm assetId={a.id} close={close} />}</DialogButton></div>}
      </Sect>
      {can.manage && <Sect title="How did it go?"><Outcome key={a.id} asset={a} /></Sect>}
    </Page>
  );
}

const outcomeInput = assetInput.pick({ twoStep: true, recovery: true });
function Outcome({ asset }: { asset: Asset }) {
  const { change } = useInside();
  const navigate = useNavigate();
  const form = useForm(outcomeInput, { twoStep: asset.twoStep, recovery: asset.recovery }, async (v) => {
    await change('PUT', `/assets/${asset.id}`, { ...bodyOf(assetInput, asset), ...v });
    void navigate('/app/protection');
  }, 'Saved');
  return (
    <FormBox form={form} button="Save">
      <ChoiceField inline form={form} name="twoStep" label="Is two-step sign-in on now?" options={[['on', 'Yes'], ['off', 'No'], ['unknown', 'Not sure'], ['not_offered', 'They don’t offer it']]} />
      <ChoiceField inline form={form} name="recovery" label="Could you get back in without your phone?" options={[['ready', 'Yes'], ['not_ready', 'No'], ['unknown', 'Not sure']]} />
    </FormBox>
  );
}
