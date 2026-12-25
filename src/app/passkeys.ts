import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { ApiError, post } from './api.ts';

export const passkeysWork = () => browserSupportsWebAuthn();

/** The browser's own errors are written for programmers. Closing the prompt is not an error at all. */
async function prompt<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NotAllowedError' || name === 'AbortError') throw new ApiError(0, 'cancelled', 'The passkey prompt was closed or timed out. Try again when you’re ready.');
    if (name === 'InvalidStateError') throw new ApiError(0, 'passkey_exists', 'This device already has a passkey for your account.');
    throw new ApiError(0, 'passkey_failed', 'Your device couldn’t use a passkey here. Try again, or use another way.');
  }
}

type AuthOptions = Parameters<typeof startAuthentication>[0]['optionsJSON'];
type NewOptions = Parameters<typeof startRegistration>[0]['optionsJSON'];

export async function signWithPasskey(path: '/auth/passkey' | '/me/security/confirm/passkey'): Promise<void> {
  const optionsJSON = await post<AuthOptions>(`${path}/options`);
  const response = await prompt(() => startAuthentication({ optionsJSON }));
  await post(`${path}/verify`, { response }, { mayContainCodes: true });
}

export async function addPasskey(name: string): Promise<void> {
  const optionsJSON = await post<NewOptions>('/me/security/passkeys/options');
  const response = await prompt(() => startRegistration({ optionsJSON }));
  await post('/me/security/passkeys', { response, name }, { mayContainCodes: true });
}
