import '../styles/site.css';
import { RACK_QUESTIONS } from '../shared/assessment/checks.ts';
import type { Answer } from '../shared/assessment/types.ts';
import { readAddress } from '../shared/watch/address.ts';
import { readSaved, save } from '../ui/saved-check.ts';

/*
 * The website is plain HTML. This adds the few things that need a script:
 * the key rack and the address box on the home page, the contact form and the sample PDF.
 */
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

/* ---------- Key rack ---------- */

const rack = byId<HTMLFormElement>('rack');
if (rack) {
  const slots = [...rack.querySelectorAll<HTMLElement>('.slot')];
  const STATE: Record<Answer, string> = { yes: 'held', no: 'away', unsure: 'unknown' };
  const questionOf = (slot: HTMLElement) => RACK_QUESTIONS[slot.dataset.slot as keyof typeof RACK_QUESTIONS];

  const words = (values: (Answer | '')[]) => {
    const count = (v: Answer) => values.filter((x) => x === v).length;
    const [held, away, unsure] = [count('yes'), count('no'), count('unsure')];
    const said = held + away + unsure;
    if (!said) return 'Start with the ones you know. Your answers stay in this browser.';
    if (held === slots.length) return 'You hold all six. The check will tell you how well they’re protected.';
    return [
      said < slots.length ? `You hold ${held || 'none'} of the ${said} you’ve answered.` : `You hold ${held || 'none'} of the six.`,
      away && `${away === 1 ? '1 is' : `${away} are`} with someone else.`,
      unsure && `You’re not sure about ${unsure}.`,
    ].filter(Boolean).join(' ');
  };
  const show = () => {
    const values = slots.map((slot) => {
      const value = slot.querySelector('select')!.value as Answer | '';
      slot.dataset.state = value ? STATE[value] : 'empty';
      return value;
    });
    byId('rack-result')!.textContent = words(values);
    byId('rack-go')!.hidden = !values.some(Boolean);
  };

  const { answers } = readSaved();
  for (const slot of slots) slot.querySelector('select')!.value = answers[questionOf(slot)] ?? '';
  show();
  rack.addEventListener('change', (e) => {
    const slot = (e.target as HTMLElement).closest<HTMLElement>('.slot');
    if (!slot) return;
    const value = slot.querySelector('select')!.value as Answer | '';
    const saved = readSaved();
    const next = { ...saved.answers };
    if (value) next[questionOf(slot)] = value; else delete next[questionOf(slot)];
    save({ ...saved, answers: next });
    rack.classList.add('is-live');
    show();
  });
  rack.addEventListener('submit', (e) => e.preventDefault());
}

/* ---------- The box for a website's address ---------- */

const ask = byId<HTMLFormElement>('home-address-form');
if (ask) {
  const box = byId<HTMLInputElement>('home-address')!;
  const error = byId('home-address-error')!;
  ask.addEventListener('submit', (e) => {
    e.preventDefault();
    const read = readAddress(box.value);
    const problem = 'problem' in read ? read.problem : '';
    error.textContent = problem;
    error.hidden = !problem;
    if (problem) { box.setAttribute('aria-invalid', 'true'); box.focus(); return; }
    location.href = `/website-check#${encodeURIComponent((read as { host: string }).host)}`;
  });
}

/* ---------- Menu on a phone ---------- */

const menu = document.querySelector<HTMLDetailsElement>('.nav-small');
if (menu) {
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary')!.focus(); } });
  document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target as Node)) menu.open = false; });
}

/* ---------- Contact ---------- */

const contact = byId<HTMLFormElement>('contact');
if (contact) void import('./contact.ts').then((m) => m.start(contact));

/* ---------- Sample report ---------- */

const pdf = byId<HTMLButtonElement>('sample-pdf');
if (pdf) {
  const error = byId('sample-error')!;
  pdf.hidden = false;
  pdf.addEventListener('click', async () => {
    if (pdf.getAttribute('aria-disabled') === 'true') return;
    pdf.setAttribute('aria-disabled', 'true');
    error.hidden = true;
    try {
      const [{ downloadPdf }, { buildReport }, { SAMPLE_DAY, sampleWorkspace }] = await Promise.all([import('../ui/pdf.ts'), import('../shared/reports.ts'), import('../shared/sample.ts')]);
      await downloadPdf(buildReport('action-plan', sampleWorkspace(), SAMPLE_DAY), 'sample-security-action-plan');
    } catch {
      error.textContent = 'The PDF couldn’t be made. Try again, or print this page instead.';
      error.hidden = false;
    }
    pdf.removeAttribute('aria-disabled');
  });
}
