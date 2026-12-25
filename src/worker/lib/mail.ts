import { brand } from '../../shared/brand.ts';
import { isLocal, type AppEnv } from '../env.ts';
import { fingerprint, newId } from './crypto.ts';
import { Problem } from './http.ts';
import { LOGO } from './mail-logo.ts';

/**
 * Emails are easy for other people to read, so they never name an account, a
 * weakness, a finding or a person's access. They say something is waiting and
 * where to sign in. Nothing here is ever used for marketing.
 */
export type Mail = {
  to: string;
  subject: string;
  lines: string[];
  code?: string;
  button?: { label: string; path: string };
  footer?: string;
  /** Makes a repeated send harmless. */
  key?: string;
};

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function render(env: AppEnv, mail: Mail): { text: string; html: string } {
  const url = mail.button && `${env.APP_ORIGIN}${mail.button.path}`;
  const footer = mail.footer ?? `${brand.name} will never ask for your passwords, keys or recovery codes.`;
  const text = [...mail.lines, mail.code && `Your code: ${mail.code}`, mail.button && `${mail.button.label}: ${url}`, footer].filter(Boolean).join('\n\n');
  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#12263a">${escape(s)}</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(mail.subject)}</title></head>
<body style="margin:0;background:#f3f6f8;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-top:6px solid #0f2c4a"><tr><td style="padding:32px">
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="padding:0 12px 0 0"><img src="cid:logo" width="36" height="36" alt="" style="display:block;border:0"></td><td style="font-size:18px;font-weight:bold;color:#0f2c4a">${escape(brand.name)}</td></tr></table>
${mail.lines.map(p).join('\n')}
${mail.code ? `<p style="margin:0 0 24px;font-size:32px;font-weight:bold;letter-spacing:4px;color:#0f2c4a">${escape(mail.code)}</p>` : ''}
${mail.button ? `<p style="margin:0 0 24px"><a href="${escape(url!)}" style="display:inline-block;padding:12px 20px;background:#17457a;color:#ffffff;font-size:16px;text-decoration:none;border-radius:4px">${escape(mail.button.label)}</a></p>` : ''}
<p style="margin:24px 0 0;font-size:14px;line-height:1.5;color:#4a5b6b">${escape(footer)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}

/** Throws if the email could not be handed over, so a caller never tells someone to look for an email that was not sent. */
export async function sendMail(env: AppEnv, mail: Mail): Promise<void> {
  const { text, html } = render(env, mail);
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (!isLocal(env)) {
      console.error(JSON.stringify({ event: 'email_not_configured' }));
      throw new Problem(503, 'email_off', 'We can’t send emails at the moment. Try again later.');
    }
    // Local development only: there is no mail server, so the email goes to the terminal.
    console.log(`\n[local email] to=${mail.to} subject=${JSON.stringify(mail.subject)}\n${text}\n[end of email]`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
      'idempotency-key': mail.key ? await fingerprint(env, 'mail', mail.key) : newId('eml'),
    },
    // The logo travels inside the email. Fetching it from our website would tell us who had opened it, and when.
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [mail.to], subject: mail.subject, text, html, attachments: [{ filename: 'logo.png', content: LOGO, content_type: 'image/png', content_id: 'logo' }] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    console.error(JSON.stringify({ event: 'email_failed', status: res.status }));
    throw new Problem(503, 'email_failed', 'We couldn’t send the email. Try again in a minute.');
  }
}

/** For emails that are helpful but not essential. A failure is logged and nothing else stops. */
export async function tryMail(env: AppEnv, mails: Mail[]): Promise<void> {
  const results = await Promise.allSettled(mails.map((m) => sendMail(env, m)));
  const failed = results.filter((r) => r.status === 'rejected').length;
  if (failed) console.error(JSON.stringify({ event: 'emails_not_sent', failed, of: mails.length }));
}
