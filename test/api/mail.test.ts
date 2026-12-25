import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendMail } from '../../src/worker/lib/mail.ts';

afterEach(() => vi.unstubAllGlobals());

describe('an email', () => {
  it('carries the logo inside it, and fetches nothing when it’s opened', async () => {
    const sent: { url: string; body: string }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { sent.push({ url, body: init.body as string }); return new Response('{}'); });
    await sendMail({ ...env, RESEND_API_KEY: 'pretend', EMAIL_FROM: 'Silverknight <hello@site.example>' }, { to: 'someone@example.test', subject: 'Your code', lines: ['Here’s your code.'], code: '1234 5678' });
    expect(sent.map((s) => s.url)).toEqual(['https://api.resend.com/emails']);
    const { html, text, attachments } = JSON.parse(sent[0]!.body) as { html: string; text: string; attachments: { filename: string; content: string; content_type: string; content_id: string }[] };

    // Each picture in it is one that came with it.
    const pictures = [...html.matchAll(/src="([^"]*)"/g)].map((m) => m[1]);
    expect(pictures).toEqual(['cid:logo']);
    expect(html).not.toMatch(/url\(|<link|background="/);
    expect(attachments).toMatchObject([{ filename: 'logo.png', content_type: 'image/png', content_id: 'logo' }]);
    expect(atob(attachments[0]!.content).slice(1, 4)).toBe('PNG');
    // Somebody whose email doesn't show pictures still sees who it's from, and the code.
    expect(html).toContain('Silverknight');
    expect(text).toContain('1234 5678');
  });
});
