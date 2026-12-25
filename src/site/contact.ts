import { enquiryInput } from '../shared/model.ts';
import { findSecrets } from '../shared/secret-guard.ts';

/** Checks the form in the browser first, so a password never leaves the page and mistakes are explained where they are. */
export function start(form: HTMLFormElement): void {
  const byId = (id: string) => document.getElementById(id)!;
  const kind = () => (form.elements.namedItem('kind') as RadioNodeList).value;
  const asked = new URLSearchParams(location.search).get('about');
  if (asked) for (const radio of form.querySelectorAll<HTMLInputElement>('[name=kind]')) radio.checked = radio.checked || radio.value === asked;
  if (asked && !['consultation', 'question', 'agency', 'waitlist'].includes(asked)) form.querySelector<HTMLInputElement>('[name=kind]')!.checked = true;

  const showWhen = () => { byId('c-when').hidden = !['consultation', 'agency'].includes(kind()); };
  showWhen();
  form.addEventListener('change', showWhen);

  const complain = (name: string, message: string) => {
    const input = form.elements.namedItem(name);
    const line = document.getElementById(`c-${name}-error`);
    if (!(input instanceof HTMLElement) || !line) return false;
    line.textContent = message;
    line.hidden = !message;
    if (message) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', [document.getElementById(`c-${name}-hint`)?.id, line.id].filter(Boolean).join(' ')); } else input.removeAttribute('aria-invalid');
    return Boolean(message);
  };
  const FIELDS = ['name', 'email', 'company', 'message', 'timing'];
  const general = byId('contact-error');
  const send = form.querySelector<HTMLButtonElement>('[type=submit]')!;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (send.getAttribute('aria-disabled') === 'true') return;
    general.hidden = true;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (!['consultation', 'agency'].includes(data.kind ?? '')) data.timing = '';
    const problems: Record<string, string> = {};
    const parsed = enquiryInput.safeParse(data);
    if (!parsed.success) for (const issue of parsed.error.issues) problems[String(issue.path[0])] ??= issue.message;
    for (const field of FIELDS) {
      const [secret] = findSecrets(data[field] ?? '');
      if (secret) problems[field] = `This looks like it contains ${secret.label}. Please take it out. We never need it, and nothing has been sent.`;
    }
    showProblems(problems);
    if (Object.keys(problems).length) return;

    send.setAttribute('aria-disabled', 'true');
    send.textContent = 'Sending';
    try {
      const res = await fetch('/api/enquiries', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(parsed.data) });
      if (res.ok) {
        form.hidden = true;
        byId('contact-tips').hidden = true;
        const done = byId('contact-done');
        done.hidden = false;
        done.focus();
        return;
      }
      const { error } = await res.json() as { error: { message: string; fields?: Record<string, string> } };
      if (error.fields) showProblems(error.fields); else { general.textContent = error.message; general.hidden = false; }
    } catch {
      general.textContent = 'We couldn’t send that. Check your connection and try again. What you’ve written is still here.';
      general.hidden = false;
    }
    send.removeAttribute('aria-disabled');
    send.textContent = 'Send';
  });

  function showProblems(problems: Record<string, string>) {
    const wrong = FIELDS.filter((f) => complain(f, problems[f] ?? ''));
    if (wrong[0]) (form.elements.namedItem(wrong[0]) as HTMLElement).focus();
  }
}
