import type { Message } from '../../shared/model.ts';
import { Typed } from './page.tsx';
import { When } from './records.tsx';

/** A conversation about one request, oldest first. Both sides read the same one. */
export const Talk = ({ messages }: { messages: Message[] }) => messages.length > 0 && (
  <ul className="talk">{messages.map((m) => (
    <li key={m.id} className={m.staff ? 'is-staff' : undefined}>
      <p className="talk-who"><strong>{m.from}</strong>{m.staff && ' from our team'} <span className="quiet"><When at={m.at} /></span></p>
      <Typed text={m.body} />
    </li>
  ))}</ul>
);
