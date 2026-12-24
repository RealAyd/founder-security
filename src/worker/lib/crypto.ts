const BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz';
const encoder = new TextEncoder();

function randomText(alphabet: string, length: number): string {
  // Values above the last whole multiple are thrown away, so every character is equally likely.
  const limit = 256 - (256 % alphabet.length);
  let out = '';
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < limit && out.length < length) out += alphabet[byte % alphabet.length];
    }
  }
  return out;
}

export const newId = (prefix: string) => `${prefix}_${randomText(BASE36, 20)}`;
/** 43 characters, about 256 bits. For session and invitation tokens. */
export const newToken = () => randomText('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', 43);
export const newLoginCode = () => randomText('0123456789', 8);
/** No letters or digits that are easily confused on paper. */
export const newRecoveryCode = () => randomText('abcdefghjkmnpqrstuvwxyz23456789', 16).replace(/(.{4})(?=.)/g, '$1-');

const toHex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

/**
 * What we store in place of anything secret. The purpose is part of the hash,
 * so a value made for one job can never be used for another.
 */
export const fingerprint = (env: { SESSION_SECRET: string }, purpose: string, value: string) => hmac(env.SESSION_SECRET, `${purpose}\n${value}`);

export function sameText(a: string, b: string): boolean {
  const [x, y] = [encoder.encode(a), encoder.encode(b)];
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
}
