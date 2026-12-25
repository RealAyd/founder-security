import { eq, sql } from 'drizzle-orm';
import * as t from '../db/schema.ts';
import { type AppEnv, features } from '../env.ts';
import { connect, iso, MINUTE } from '../lib/http.ts';
import { type Mail, tryMail } from '../lib/mail.ts';
import { lookUp } from './look.ts';

/** The cheapest plan with Have I Been Pwned allows ten a minute, and people looking for themselves come first. */
const AT_A_TIME = 3;
/** While one run is busy with an address, no other run starts on it. If it's cut off, the address waits this long. */
const BUSY = 30 * MINUTE;

/** Looks again at addresses people have asked us to keep an eye on, about once a week each. */
export async function addressRounds(env: AppEnv, now = Date.now()): Promise<number> {
  if (!features(env).leaks) return 0;
  const db = connect(env.DB);
  const due = await db.update(t.personalEmails).set({ dueAt: iso(now + BUSY) }).where(sql`${t.personalEmails.id} in (select id from personal_emails where due_at <= ${iso(now)} order by due_at limit ${AT_A_TIME})`).returning();
  const tell = new Set<string>();
  for (const row of due) {
    try {
      const { result, fresh } = await lookUp(env, db, row, now);
      // The first look is for somebody who's sitting there waiting for it. News is what turns up once they've gone.
      if (row.result && fresh.some((b) => b.source !== 'spam')) tell.add(row.userId);
      if (result === 'busy') break;
    } catch (error) { console.error(JSON.stringify({ event: 'address_failed', address: row.id, message: error instanceof Error ? error.message.split('\n')[0] : 'unknown' })); }
  }
  if (due.length) console.log(JSON.stringify({ event: 'addresses', looks: due.length }));
  const mails: Mail[] = [];
  for (const userId of tell) {
    const [user] = await db.select({ email: t.users.email, news: t.users.personalNews }).from(t.users).where(eq(t.users.id, userId));
    if (user?.news) mails.push({
      to: user.email, subject: 'Something new in your personal check',
      lines: ['We looked again at the email addresses you asked us to keep an eye on, and something new has come up.', 'We leave the details out of emails. Sign in to see what it is.'],
      button: { label: 'Open your personal check', path: '/app/personal' }, footer: 'You can turn these emails off on the same page.', key: `leak:${userId}:${now}`,
    });
  }
  await tryMail(env, mails);
  return due.length;
}
