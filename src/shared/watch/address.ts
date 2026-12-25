/** Endings that only mean something inside a building, or nowhere at all. */
const NOT_PUBLIC = new Set(['localhost', 'local', 'internal', 'intranet', 'private', 'lan', 'home', 'corp', 'arpa', 'test', 'example', 'invalid', 'onion', 'alt', 'localdomain', 'workgroup']);
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** A name that could belong to a website anyone can visit. Numbers, single words and private networks can't. */
export function isPublicName(host: string): boolean {
  const labels = host.split('.');
  const ending = labels.at(-1)!;
  if (host.length > 253 || labels.length < 2 || !labels.every((l) => LABEL.test(l))) return false;
  // Every real ending has a letter in it, so this refuses addresses made of numbers however they're written.
  if (!/[a-z]/.test(ending) || ending.startsWith('0x')) return false;
  return !NOT_PUBLIC.has(ending);
}

/** example.com and www.example.com are the same website to everybody but a computer. */
export const plainHost = (host: string) => host.toLowerCase().replace(/\.$/, '').replace(/^www\.(?=[^.]+\.)/, '');

export type ReadAddress = { host: string } | { problem: string };

/** Reads whatever somebody types or pastes as their website, and gives back its name without "www." */
export function readAddress(input: string): ReadAddress {
  const typed = input.trim();
  if (!typed) return { problem: 'Enter your website’s address, like example.co.uk.' };
  if (/^[^\s/@]+@[^\s/@]+$/.test(typed)) return { problem: 'That’s an email address. Enter the address of your website, like example.co.uk.' };
  if (/\s/.test(typed)) return { problem: 'A web address has no spaces in it. Enter something like example.co.uk.' };
  let url: URL;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`); } catch { return { problem: 'We can’t read that as a web address. Enter something like example.co.uk.' }; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { problem: 'Enter a web address, like example.co.uk.' };
  if (url.username || url.password) return { problem: 'Take the sign-in details out of that address. We never want them.' };
  if (url.port) return { problem: 'We can only check a website at its ordinary address, without a number after a colon.' };
  const host = plainHost(url.hostname);
  if (!isPublicName(host)) return { problem: host.includes('.') ? 'We can only check a website that’s on the public internet, at an address like example.co.uk.' : 'That needs its ending too, like example.co.uk or example.com.' };
  return { host };
}
