/** Our server said no, or couldn't be reached. The message is written for the person reading it. */
export class Refused extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** For pages outside the app, which have no account behind them. */
export async function send<T>(path: string, body: unknown): Promise<T> {
  let reply: Response;
  try { reply = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Refused(0, 'offline', 'We couldn’t reach our server. Check your connection, then try again.'); }
  const said = await reply.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  if (reply.ok && said) return said as T;
  throw new Refused(reply.status, said?.error?.code ?? 'failed', said?.error?.message ?? 'Something went wrong on our side. Try again in a minute.');
}
