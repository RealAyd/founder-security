import { findSecretsIn, secretMessage } from '../shared/secret-guard.ts';

/** Something the person needs to know about, in words they can act on. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}, readonly link: string | null = null) {
    super(message);
  }
}
export const asProblem = (error: unknown): ApiError => {
  if (error instanceof ApiError) return error;
  console.error(error);
  return new ApiError(0, 'unexpected', 'Something went wrong on this page. Reload it and try again.');
};

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type Options = {
  /** Sign-in codes, passkeys, invitations and the word behind somebody's website code look like secrets because they are. Only those calls may carry one. */
  mayContainCodes?: boolean;
};

/** Set by the session and by the "confirm it's you" dialog, which both need to step in from the outside. */
export const hooks: { signedOut: () => void; confirmIdentity: () => Promise<boolean> } = { signedOut: () => {}, confirmIdentity: async () => false };

/** Opens a request. Anything that looks like a password or key stops here, before it leaves the browser. */
export async function open(method: Method, path: string, body?: unknown, options: Options = {}): Promise<Response> {
  if (body !== undefined && !options.mayContainCodes) {
    const found = findSecretsIn(body);
    if (found.length) throw new ApiError(422, 'secret', secretMessage(found));
  }
  const res = await fetch(`/api${path}`, method === 'GET' ? {} : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
    .catch(() => { throw new ApiError(0, 'offline', 'We couldn’t reach our server. Check your connection, then try again.'); });
  if (res.ok) return res;
  const { error } = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string; fields?: Record<string, string>; link?: string } };
  if (error?.code === 'signed_out') hooks.signedOut();
  throw new ApiError(res.status, error?.code ?? 'unexpected', error?.message ?? 'Something went wrong on our side. Try again in a moment.', error?.fields, error?.link);
}

export async function api<T>(method: Method, path: string, body?: unknown, options?: Options): Promise<T> {
  const attempt = async () => (await open(method, path, body, options)).json() as Promise<T>;
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'confirm_identity') throw error;
    if (!(await hooks.confirmIdentity())) throw new ApiError(0, 'cancelled', 'Nothing was changed, because you didn’t confirm it’s you.');
    return attempt();
  }
}
export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T = unknown>(path: string, body?: unknown, options?: Options) => api<T>('POST', path, body, options);
