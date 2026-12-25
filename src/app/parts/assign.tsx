import { Link } from 'react-router';
import { taskInput } from '../../shared/model.ts';
import { useInside } from '../session.tsx';
import { FormBox, SelectField, useForm } from './form.tsx';
import { assigneeOptions } from './records.tsx';

const input = taskInput.pick({ assigneeId: true });

/** Gives a task or a finding to somebody. It can be a person who has been invited and hasn't joined yet. */
export function AssignForm({ to, what, save, close }: { to: string | null; what: string; save: (assigneeId: string | null) => Promise<unknown>; close: () => void }) {
  const { ws } = useInside();
  const options = assigneeOptions(ws);
  const form = useForm(input, { assigneeId: to }, async (v) => { await save(v.assigneeId); close(); }, 'Saved');
  return (
    <FormBox form={form} button="Save" cancel={close}>
      <SelectField form={form} name="assigneeId" label="Give it to" empty="Nobody in particular" options={options} hint={<>They’ll get an email saying there’s {what}, without saying what it is. {options.length < 2 && <>To give work to somebody else, <Link to="/app/settings/team">invite them first</Link>.</>}</>} />
    </FormBox>
  );
}
