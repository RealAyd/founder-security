/** Dates without a time are stored as YYYY-MM-DD, and moments as ISO timestamps. */
export const dayOf = (at: Date | string = new Date()) => (typeof at === 'string' ? at : at.toISOString()).slice(0, 10);
export const addDays = (day: string, n: number) => dayOf(new Date(Date.parse(`${day.slice(0, 10)}T00:00:00Z`) + n * 86_400_000));
/** Whole days from a to b. Negative when b is earlier. */
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

const long = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const formatDay = (day: string | null | undefined, style: 'long' | 'short' = 'long') =>
  day ? (style === 'long' ? long : short).format(new Date(`${day.slice(0, 10)}T00:00:00Z`)) : 'Not recorded';
export const formatMonth = (ym: string) => month.format(new Date(`${ym}-01T00:00:00Z`));

export function relativeDay(day: string, today = dayOf()): string {
  const n = daysBetween(today, day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 0) return n < 60 ? `in ${n} days` : `on ${formatDay(day, 'short')}`;
  return n > -60 ? `${-n} days ago` : `on ${formatDay(day, 'short')}`;
}

export const pounds = (pence: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: pence % 100 ? 2 : 0 }).format(pence / 100);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const listOf = (items: string[], last = 'and') => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${last} ${items.at(-1)}`);
