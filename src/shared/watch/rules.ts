import { formatDay, listOf, plural } from '../dates.ts';
import type { Problem, Rule, Seen } from './types.ts';

/*
 * Every problem the website check can report, in the words people read. One place, so that the free page,
 * the app, the action plan and the reports always say the same thing about the same problem.
 *
 * `place` and `more` come from somebody's website, so they can say anything at all. They're only ever shown
 * as text, and only the ones that look like an address, a path or a name are put into something to paste.
 */
const rule = (r: Rule) => r;
const nth = (p: Seen, n: number, otherwise = '') => p.more[n] || otherwise;
const date = (text: string) => (/^\d{4}-\d\d-\d\d/.test(text) ? formatDay(text) : 'a date we couldn’t read');

/** Something short and plain, or nothing. For text that somebody will paste into a tool that follows instructions. */
const plain = (text: string, otherwise: string) => (/^[\w./:@-]{1,120}$/.test(text) ? text : otherwise);
const careful = 'Change only what’s needed for this, tell me what you changed, and tell me how to check that it worked.';

type FileKind = 'settings' | 'code' | 'database' | 'backup' | 'keys' | 'leftover';
const FILES: Record<FileKind, { title: string; why: string; fix: string[]; ask: (path: string) => string }> = {
  settings: {
    title: 'Your settings file is open to anyone',
    why: 'These files usually hold the passwords and keys for your database, payments and email. Programs look for them on every website, all day long, so treat everything in it as stolen.',
    fix: ['Take the file off your website today.', 'Make a new password or key for everything that’s in it, and cancel the old ones. Taking the file away doesn’t take back the copies.', 'Look in each of those services for anything you don’t recognise.'],
    ask: (path) => `Anyone can open ${path} on my live website. It holds settings and keys. Stop it being published, keep those values on the server instead, and make sure no other file that starts with a dot is published. Don’t print anything that’s in it. I’ll replace the keys myself. ${careful}`,
  },
  code: {
    title: 'Anyone can download your source code',
    why: 'Your website is publishing the hidden folder that holds its code and every change ever made to it. That often includes keys somebody thought they’d deleted.',
    fix: ['Stop your website publishing the .git folder. Your hosting company can tell you how.', 'Make a new password or key for any that were ever in the code, even if they were taken out later.', 'Check who else has a copy of the code.'],
    ask: (path) => `Anyone can open ${path} on my live website, so all my source code and its history can be downloaded. Publish only the built website, never the .git folder. ${careful}`,
  },
  database: {
    title: 'A copy of your database can be downloaded',
    why: 'Anyone who guesses the address gets everything that was in your database when the copy was made. If that includes information about people, the law may give you 72 hours to report it.',
    fix: ['Delete the file from your website today, and keep a copy somewhere private so you can see what was in it.', 'Ask your hosting company for the record of who downloaded it.', 'If it held personal information, read the ICO’s advice on reporting a data breach. In the UK you may have 72 hours.', 'Reset any passwords and keys that were in it.'],
    ask: (path) => `A copy of my database can be downloaded at ${path} on my live website. Stop it being published, and make sure backups are never saved in a folder that visitors can reach. ${careful}`,
  },
  backup: {
    title: 'A backup of your website can be downloaded',
    why: 'Backups usually hold everything: the code, the settings and the passwords in them.',
    fix: ['Delete the file from your website today, and keep a copy somewhere private.', 'Make a new password or key for everything that was in it.', 'Ask your hosting company for the record of who downloaded it.'],
    ask: (path) => `A backup of my website can be downloaded at ${path}. Stop it being published, and make sure backups are never saved in a folder that visitors can reach. ${careful}`,
  },
  keys: {
    title: 'A private key is open to anyone',
    why: 'This kind of file signs in to a service on your behalf, with no password and no second step.',
    fix: ['Cancel that key in the service it belongs to, today, and make a new one.', 'Take the file off your website.', 'Look in that service for anything you don’t recognise.'],
    ask: (path) => `A private key file can be downloaded at ${path} on my live website. Stop it being published and keep it in the server’s secrets instead. Don’t print what’s in it. I’ll replace the key myself. ${careful}`,
  },
  leftover: {
    title: 'A working file was left on your website',
    why: 'It isn’t secret on its own, but it tells a stranger how your website is put together and what else to try.',
    fix: ['Take the file off your website.', 'Publish only the finished website, not the folder you work in.'],
    ask: (path) => `${path} is published on my live website and shouldn’t be. Publish only the built website, not the working folder. ${careful}`,
  },
};
const fileKind = (p: Seen) => FILES[p.more[0] as FileKind] ?? FILES.leftover;

export const PROTECTIONS = {
  hsts: { label: 'Always use a secure connection', header: 'Strict-Transport-Security: max-age=31536000; includeSubDomains' },
  framing: { label: 'Don’t let another website show this one inside itself', header: 'Content-Security-Policy: frame-ancestors \'none\'' },
  sniffing: { label: 'Don’t guess what kind of file something is', header: 'X-Content-Type-Options: nosniff' },
} as const;
export type Protection = keyof typeof PROTECTIONS;
const protections = (p: Seen) => p.more.filter((m): m is Protection => m in PROTECTIONS).map((m) => PROTECTIONS[m]);

export const RULES = {
  /* ---------- Domain and email records ---------- */
  'no-address': rule({
    step: 'records', group: 'broken', severity: 'critical', area: 'ownership', effort: 'minutes',
    title: (_, host) => `${host} doesn’t lead anywhere`,
    why: () => 'The internet’s address book has nothing for this name, so nobody can open your website.',
    fix: () => ['Check the domain is still registered and paid for.', 'Check its records still point at your hosting.'],
  }),
  'domain-suspended': rule({
    step: 'records', group: 'broken', severity: 'critical', area: 'ownership', effort: 'hours',
    title: () => 'Your domain has been put on hold',
    why: () => 'While it’s on hold, your website and email can’t work. The usual reasons are an unpaid renewal, or contact details that nobody confirmed.',
    fix: (p) => [`Sign in to ${nth(p, 0, 'the company your domain is registered with')} and look for a message about it.`, 'Pay the renewal, or confirm the contact details, whichever it asks for.', 'Check its emails go to an address you read.'],
  }),
  'domain-expiry': rule({
    step: 'records', group: 'undone', severity: 'medium', area: 'ownership', effort: 'minutes',
    title: (p) => (nth(p, 1) === 'past' ? `Your domain ran out on ${date(p.place)}` : `Your domain is due for renewal on ${date(p.place)}`),
    why: () => 'If it lapses, your website and email stop, and somebody else can buy the name.',
    fix: (p) => [`Sign in to ${nth(p, 0, 'the company your domain is registered with')}.`, 'Check automatic renewal is on and the card hasn’t expired.', 'Check the renewal emails go to an address you read.'],
  }),
  'domain-unlocked': rule({
    step: 'records', group: 'undone', severity: 'low', area: 'ownership', effort: 'minutes',
    title: () => 'Your domain isn’t locked against being moved',
    why: () => 'The lock is free. Without it, somebody who gets into your account, or talks the support team round, can move your domain to an account of their own.',
    fix: (p) => [`Sign in to ${nth(p, 0, 'the company your domain is registered with')} and turn on the transfer lock. It’s sometimes called a registrar lock.`, 'Leave it on, unless you’re moving the domain yourself.'],
  }),
  'nameservers-changed': rule({
    step: 'records', group: 'open', severity: 'high', area: 'ownership', effort: 'minutes',
    title: () => 'Somebody changed who runs your domain’s records',
    why: (p) => `They’re now kept at ${p.place}. They were at ${nth(p, 0, 'another company')}. Whoever runs these records decides where your website and email go.`,
    fix: () => ['If this was you or your developer, tell us below and we’ll remember it.', 'If it wasn’t, sign in to the company your domain is registered with, change your password and put the old ones back.'],
  }),
  'mail-changed': rule({
    step: 'records', group: 'open', severity: 'high', area: 'ownership', effort: 'minutes',
    title: () => 'Somebody changed where your email goes',
    why: (p) => `Email to you now goes to ${p.place}. It used to go to ${nth(p, 0, 'another service')}. Whoever gets your email can reset the password for almost everything else.`,
    fix: () => ['If this was you or your developer, tell us below and we’ll remember it.', 'If it wasn’t, put the old records back today, then change the password for wherever your domain’s records are kept.'],
  }),
  'no-dmarc': rule({
    step: 'records', group: 'open', severity: 'medium', area: 'authentication', effort: 'minutes',
    title: (p, host) => `Anyone can send email that looks like it’s from ${p.place || host}`,
    why: () => 'There’s no DMARC record, which is how you tell other email services to refuse fakes. It’s how customers end up with a false invoice that seems to come from you.',
    fix: (p) => (nth(p, 0) === 'no-email'
      ? ['This domain doesn’t receive email, so you can refuse all of it.', 'Where your domain’s records are kept, add a TXT record named _dmarc with the value: v=DMARC1; p=reject', 'If you do send email from it, use p=none first and check your own email still arrives.']
      : ['Where your domain’s records are kept, add a TXT record named _dmarc with the value: v=DMARC1; p=none; rua=mailto: and then an address of yours that can receive reports.', 'After two weeks, read the reports and check your own email passes. Your email provider can help.', 'Then change p=none to p=quarantine, so that fakes go to junk.']),
  }),
  'dmarc-broken': rule({
    step: 'records', group: 'broken', severity: 'medium', area: 'authentication', effort: 'minutes',
    title: () => 'The record that stops fake email is being ignored',
    why: (p) => (nth(p, 0) === 'twice' ? 'You have two DMARC records. When there’s more than one, email services ignore them all.' : 'Your DMARC record has a mistake in it, so email services ignore it.'),
    fix: () => ['Where your domain’s records are kept, find the TXT records named _dmarc.', 'Keep one. It should start with v=DMARC1; and then say p=none, p=quarantine or p=reject.'],
  }),
  'dmarc-watching': rule({
    step: 'records', group: 'undone', severity: 'low', area: 'authentication', effort: 'hours',
    title: () => 'Fake email in your name is reported, but still delivered',
    why: () => 'Your DMARC record says p=none. That asks other email services to tell you about fakes, not to stop them.',
    fix: () => ['Read the reports and check that everything you send passes, including invoices and newsletters.', 'Then change p=none to p=quarantine, so that fakes go to junk.'],
  }),
  'no-spf': rule({
    step: 'records', group: 'undone', severity: 'medium', area: 'authentication', effort: 'minutes',
    title: () => 'There’s no list of who may send email for you',
    why: () => 'Email services use this list, called an SPF record, to tell your email from fakes. Without it, your real email is more likely to land in junk too.',
    fix: (p) => (nth(p, 0) === 'no-email'
      ? ['If nothing sends email from this domain, add a TXT record for the domain itself with the value: v=spf1 -all']
      : ['Look in your email provider’s help pages for “SPF”. They give you the exact value.', 'Add it as a TXT record for the domain itself, where your domain’s records are kept.', 'Have only one. If several services send email for you, they all go in the same record.']),
  }),
  'spf-open': rule({
    step: 'records', group: 'open', severity: 'high', area: 'authentication', effort: 'minutes',
    title: () => 'Your email record tells everyone they may send as you',
    why: () => 'Your SPF record ends in +all, which means “anybody at all”. It’s worse than having no record, because fakes now pass the check.',
    fix: () => ['Where your domain’s records are kept, find the TXT record that starts with v=spf1.', 'Change +all at the end to ~all.', 'Send yourself an email from each service you use, to check they still arrive.'],
  }),
  'spf-twice': rule({
    step: 'records', group: 'broken', severity: 'medium', area: 'authentication', effort: 'minutes',
    title: () => 'You have two email records, so neither one counts',
    why: () => 'There may only be one SPF record. With two, email services treat it as a mistake and your email can be refused.',
    fix: () => ['Where your domain’s records are kept, find both TXT records that start with v=spf1.', 'Put everything into one of them, with a single ~all at the end, then delete the other.'],
  }),
  'mail-dead': rule({
    step: 'records', group: 'broken', severity: 'high', area: 'continuity', effort: 'minutes',
    title: () => 'Email sent to you may not be arriving',
    why: (p) => `Your records send your email to ${p.place}, and that doesn’t exist.`,
    fix: () => ['Where your domain’s records are kept, look at the MX records.', 'Compare them with the ones in your email provider’s help pages, and correct them.', 'Send yourself an email from another account to check.'],
  }),
  'borrowed-address': rule({
    step: 'records', group: 'undone', severity: 'low', area: 'ownership', effort: 'hours',
    title: () => 'Your website is at an address you don’t own',
    why: (p) => `It ends in ${p.place}, which belongs to the company that runs it. If you leave them, or they close your account, the address goes too, along with every link to it.`,
    fix: () => ['Register a domain of your own, in the business’s name.', 'Connect it in the settings of the tool you built with.', 'Use your own address everywhere from then on.'],
  }),

  /* ---------- The home page ---------- */
  'site-down': rule({
    step: 'front', group: 'broken', severity: 'critical', area: 'continuity', effort: 'hours',
    title: () => 'Your website isn’t opening',
    why: () => 'We tried your home page and nothing answered.',
    fix: () => ['Try it yourself, on a phone that isn’t on your wifi.', 'Sign in to your hosting and look for a message, such as an unpaid bill or a failed update.', 'If you changed something today, put it back.'],
  }),
  'sent-away': rule({
    step: 'front', group: 'open', severity: 'critical', area: 'ownership', effort: 'minutes',
    title: (p, host) => `${host} now sends people to ${p.place}`,
    why: (p) => `${nth(p, 0) ? `It used to send them to ${nth(p, 0)}` : 'It used to show them your own website'}. If you didn’t change it, somebody else is choosing where your visitors end up. That’s what a break-in often looks like.`,
    fix: () => ['If this was you or your developer, tell us below and we’ll remember it.', 'If it wasn’t, sign in to your hosting, change your password and publish your last good copy.', 'Then check your domain’s records still point at your own hosting.'],
  }),
  'page-error': rule({
    step: 'front', group: 'broken', severity: 'high', area: 'continuity', effort: 'hours',
    title: () => 'Your home page shows an error',
    why: (p) => `Your website answered, but with error ${p.place} where your home page should be.`,
    fix: () => ['Try it yourself, on a phone that isn’t on your wifi.', 'Look at your hosting’s logs for the moment it started.', 'If you changed something today, put it back.'],
    ask: (p) => `My live home page answers with error ${plain(p.place, 'a server error')}. Look at the logs and the last change that was published, and tell me the cause before you fix it. ${careful}`,
  }),
  'default-page': rule({
    step: 'front', group: 'broken', severity: 'high', area: 'continuity', effort: 'hours',
    title: () => 'Visitors see your server’s starting page, not your website',
    why: (p) => `The page is titled “${p.place}”. That’s what a server shows before a website has been put on it.`,
    fix: () => ['Check your domain points at the place your website is published.', 'Publish your website again.'],
  }),
  'no-https': rule({
    step: 'front', group: 'open', severity: 'high', area: 'application', effort: 'hours',
    title: () => 'Your website has no secure connection',
    why: () => 'It only opens with http://, so anything people type into it can be read on the way, including passwords. Browsers label it “Not secure”.',
    fix: () => ['Turn on HTTPS in your hosting settings. Almost every hosting company includes it for free.', 'Then make http:// send people to https://.'],
  }),
  'bad-certificate': rule({
    step: 'front', group: 'broken', severity: 'critical', area: 'continuity', effort: 'minutes',
    title: () => 'Visitors see a warning instead of your website',
    why: () => 'The certificate that proves this is really your website has run out, or belongs to another address. Browsers stop people before they get to you.',
    fix: () => ['Open your hosting settings and renew the certificate. It may be under SSL, TLS or HTTPS.', 'Check it covers this exact address, with and without www.', 'Turn on automatic renewal.'],
  }),
  'http-open': rule({
    step: 'front', group: 'open', severity: 'medium', area: 'application', effort: 'minutes',
    title: () => 'Your website still opens without protection',
    why: () => 'Somebody who types your address, or follows an old link, stays on the unprotected copy. Anyone on the same wifi can read or change what they see.',
    fix: () => ['Turn on “Always use HTTPS” or “Force HTTPS” in your hosting settings.', 'Type http:// before your address, and check it changes to https://.'],
    ask: () => `My website still opens at its http:// address. Send every http:// visit to the same page at https://, with a permanent redirect. ${careful}`,
  }),
  'mixed-content': rule({
    step: 'front', group: 'open', severity: 'medium', area: 'application', effort: 'minutes',
    title: () => 'Part of your home page arrives without protection',
    why: () => 'The page itself is protected, but it loads code, or sends a form, over a connection that isn’t. Browsers block some of these, so something may not be working.',
    fix: (p) => [`Look for these addresses in your home page: ${listOf(p.more.slice(0, 5))}.`, 'Change http:// to https:// in each one.'],
    ask: () => `My home page is served over https:// but loads scripts or sends forms to http:// addresses. Find every one and change it to https://. ${careful}`,
  }),
  'missing-protections': rule({
    step: 'front', group: 'undone', severity: 'low', area: 'application', effort: 'minutes',
    title: () => 'Your website doesn’t ask browsers for their extra protection',
    why: (p) => `Browsers can block some attacks for you, but only if your website asks. Yours doesn’t ask for ${plural(p.more.length, 'of them', 'of them')}. This makes an attack harder. It isn’t a way in by itself.`,
    fix: (p) => ['Ask whoever built your website, or the tool you built it with, to add these to every page:', ...protections(p).map((x) => `${x.label}. ${x.header}`)],
    ask: (p) => `Add these response headers to every page of my website: ${protections(p).map((x) => x.header).join(' | ')}. If something on the site needs to be shown inside another website, tell me first. ${careful}`,
  }),
  'weak-cookies': rule({
    step: 'front', group: 'undone', severity: 'medium', area: 'application', effort: 'minutes',
    title: () => 'The cookies that keep people signed in aren’t protected',
    why: (p) => `${listOf(p.more.slice(0, 5))} can be read by code on the page, or sent over a connection that isn’t secure. Stealing one is as good as knowing somebody’s password.`,
    fix: () => ['Ask whoever built your website to set Secure, HttpOnly and SameSite on every cookie that keeps somebody signed in.'],
    ask: () => `Some cookies on my website are set without Secure or HttpOnly. For every cookie that keeps a person signed in, set Secure, HttpOnly and SameSite=Lax. ${careful}`,
  }),
  'old-php': rule({
    step: 'front', group: 'open', severity: 'medium', area: 'application', effort: 'hours',
    title: (p) => `Your server says it runs PHP ${p.place}, which no longer gets fixes`,
    why: (p) => `Security fixes for it stopped on ${date(nth(p, 0))}. A weakness found since then stays open, unless your hosting company repairs old versions itself.`,
    fix: () => ['Ask your hosting company whether they still repair this version.', 'Choose a newer PHP version in your hosting settings. Try it on a test copy first, because old plugins can break.'],
  }),
  'old-wordpress': rule({
    step: 'front', group: 'open', severity: 'high', area: 'application', effort: 'minutes',
    title: (p) => `Your WordPress is out of date (${p.place})`,
    why: (p) => `${nth(p, 0) ? `Version ${nth(p, 0)} fixes security problems in yours.` : 'It’s too old to get security fixes.'} Every fix also tells attackers what to try on websites that haven’t updated.`,
    fix: () => ['Take a backup.', 'In WordPress, open Dashboard, then Updates, and install the newest version.', 'Update every plugin and theme too, and delete the ones you don’t use.', 'Turn on automatic updates.'],
  }),
  'wordpress-install': rule({
    step: 'front', group: 'open', severity: 'critical', area: 'application', effort: 'minutes',
    title: () => 'Anyone can finish setting up your WordPress, and own it',
    why: () => 'The installer is still waiting. Whoever finishes it first chooses the password, and programs search for these all day.',
    fix: () => ['Finish the setup now, with a password from your password manager.', 'If you don’t need WordPress there, delete it.', 'If the setup turns out to be finished by somebody else, delete everything and start again.'],
  }),
  placeholder: rule({
    step: 'front', group: 'undone', severity: 'medium', area: 'application', effort: 'minutes',
    title: () => 'Your home page still has the words it came with',
    why: (p) => `We found “${p.place}”. It’s what people see in search results and when somebody shares your link, and it tells attackers nobody has looked closely.`,
    fix: () => ['Give the page its own title and description.', 'Look through the site for any other sample text or pictures.'],
    ask: () => `The title, description or text of my live home page is still the sample it came with. Find every place where sample text is left, list them, and ask me what each should say. ${careful}`,
  }),
  'hidden-from-search': rule({
    step: 'front', group: 'undone', severity: 'medium', area: 'application', effort: 'minutes',
    title: () => 'Search engines have been told to ignore your website',
    why: () => 'That’s right for a test copy. On a live website it’s usually a setting somebody forgot to change back, and nobody can find you.',
    fix: () => ['If this is your live website, look for “noindex”, “Discourage search engines” or “Disallow: /” in your settings, and turn it off.', 'If it’s a test copy, leave it, and put a password on it as well.'],
    ask: () => `Search engines are told not to list my live website, by a noindex setting or by robots.txt. Allow them to list the public pages, and keep private pages out. ${careful}`,
  }),
  'local-links': rule({
    step: 'front', group: 'broken', severity: 'medium', area: 'application', effort: 'minutes',
    title: () => 'Your home page points at somebody’s own computer',
    why: () => 'It has links to “localhost”, which only work on the computer it was built on. Everybody else gets an error.',
    fix: (p) => [`Look for these in your home page: ${listOf(p.more.slice(0, 5))}.`, 'Change each one to your live address.'],
    ask: () => `My live home page still links to localhost addresses. Find every one across the site and use the live address instead. ${careful}`,
  }),

  /* ---------- Files left open ---------- */
  'open-file': rule({
    step: 'doors', group: 'open', severity: 'critical', area: 'credentials', effort: 'hours',
    title: (p) => `${fileKind(p).title}: ${p.place}`,
    why: (p) => fileKind(p).why,
    fix: (p) => fileKind(p).fix,
    ask: (p) => fileKind(p).ask(plain(p.place, 'a private file')),
  }),
  'open-tool': rule({
    step: 'doors', group: 'open', severity: 'high', area: 'application', effort: 'minutes',
    title: (p) => `${nth(p, 0, 'An admin tool')} is open to anyone: ${p.place}`,
    why: (p) => (nth(p, 1) === 'shows'
      ? 'It shows how your server is set up, which tells an attacker what to try.'
      : 'It’s the front door to your database. Anyone can sit and try passwords, and old versions have ways round them.'),
    fix: () => ['If you don’t use it, delete it.', 'If you do, let only your own network or a password in front of it reach it.'],
    ask: (p) => `${plain(p.place, 'An admin tool')} can be opened by anyone on my live website. Remove it, or make sure only I can reach it. ${careful}`,
  }),
  'open-list': rule({
    step: 'doors', group: 'open', severity: 'medium', area: 'application', effort: 'minutes',
    title: (p) => `Anyone can look through the files in ${p.place}`,
    why: () => 'Your server lists everything in this folder. If your customers send you documents or pictures, they may be in it.',
    fix: () => ['Turn off “directory listing” in your hosting settings.', 'Look through the folder yourself, and move anything private somewhere else.'],
    ask: (p) => `My live website lists every file in ${plain(p.place, 'a folder')}. Turn off directory listing, and tell me if anything private is stored there. ${careful}`,
  }),
  'open-docs': rule({
    step: 'doors', group: 'undone', severity: 'low', area: 'application', effort: 'minutes',
    title: (p) => `The instructions for your API are public: ${p.place}`,
    why: () => 'It lists every request your server accepts. That’s fine if you meant to share it. If you didn’t, it’s a map for somebody looking for a way in.',
    fix: () => ['If it’s only for your own team, turn it off on the live website.', 'Either way, check that every request in it asks who’s calling.'],
    ask: (p) => `The API documentation at ${plain(p.place, 'my API')} is public. Turn it off on the live website, and list any request that works without signing in. ${careful}`,
  }),
  'no-security-txt': rule({
    step: 'doors', group: 'undone', severity: 'low', area: 'application', effort: 'minutes',
    title: () => 'There’s no way for somebody to tell you about a weakness',
    why: () => 'People who find problems look for a small file called security.txt. If it isn’t there, many give up and you never hear.',
    fix: () => ['Make a page or an email address for security messages, and make sure somebody reads it.', 'Put it in a file at /.well-known/security.txt. The website securitytxt.org writes it for you.'],
    ask: () => `Add a file at /.well-known/security.txt with a Contact line and an Expires line one year from now. Ask me which email address to use. ${careful}`,
  }),

  /* ---------- The code sent to visitors ---------- */
  'key-in-code': rule({
    step: 'scripts', group: 'open', severity: 'critical', area: 'credentials', effort: 'hours',
    title: (p) => `${nth(p, 0, 'A secret key')} is in the code everybody can read`,
    why: (p) => `We found it in ${p.place}. Anyone can open your website’s code in their browser and copy it, and programs do that all day. Treat it as stolen.`,
    fix: (p) => [`In ${nth(p, 1, 'the service it belongs to')}, make a new key and cancel this one. Hiding it doesn’t take back the copies.`, 'Move whatever uses it from the browser to your server, so visitors never receive it.', `Look in ${nth(p, 1, 'that service')} for anything you don’t recognise.`],
    ask: (p) => `A secret key for ${/^[A-Za-z. ]{2,30}$/.test(nth(p, 1)) ? nth(p, 1) : 'a service'} is in the code my website sends to the browser. Move everything that uses it to server code, read the key from a server secret there, and remove it from the browser code. Don’t print the key. I’ll make a new one myself. ${careful}`,
  }),
  'check-key': rule({
    step: 'scripts', group: 'undone', severity: 'low', area: 'credentials', effort: 'minutes',
    title: () => 'Check that your Google key only works for you',
    why: (p) => `It’s normal for a Google Maps or Firebase key to be in your website’s code, and we found one in ${p.place}. But unless it’s limited to your website, anyone can use it and you get the bill.`,
    fix: () => ['In Google Cloud, open APIs and services, then Credentials, and choose the key.', 'Under Application restrictions, choose Websites and add your address.', 'Under API restrictions, choose only the ones you use. Never include Gemini.'],
  }),
  'test-payments': rule({
    step: 'scripts', group: 'broken', severity: 'high', area: 'application', effort: 'minutes',
    title: (p) => `Your live website is taking pretend payments (${nth(p, 0, 'test mode')})`,
    why: () => 'It uses the key for practising, so a customer’s card is never charged. Some people know the test card numbers and could order for free.',
    fix: (p) => [`In ${nth(p, 0, 'your payment service')}, copy the live key that starts with pk_live.`, 'Use it on the live website, along with the live secret key on your server.', 'Buy something small yourself, and check the money arrives.'],
    ask: () => `My live website uses a test payments key. Read the payment keys from settings, use the live ones on the live website and the test ones everywhere else, and tell me which settings to fill in. Don’t ask me to paste a secret key here. ${careful}`,
  }),
  'test-signin': rule({
    step: 'scripts', group: 'undone', severity: 'medium', area: 'application', effort: 'hours',
    title: (p) => `Your live website signs people in with ${nth(p, 0, 'a test service')}’s practice setup`,
    why: () => 'The practice setup has lower limits and weaker protection, and isn’t meant for real customers.',
    fix: (p) => [`In ${nth(p, 0, 'the service')}, make a production instance for your domain.`, 'Use its keys on the live website, then sign up with a new address to check it.'],
  }),
  'source-maps': rule({
    step: 'scripts', group: 'undone', severity: 'low', area: 'application', effort: 'minutes',
    title: () => 'Anyone can read your original source code',
    why: (p) => `Your website publishes ${p.place}, which turns its squashed code back into the version you wrote, with its comments. It isn’t a way in by itself, but it makes looking for one much quicker.`,
    fix: () => ['Turn off “source maps” for the live website, or send them only to your error tracker.'],
    ask: () => `My live website publishes its source maps. Stop publishing the .map files. If an error tracker needs them, upload them to it instead. ${careful}`,
  }),
  'old-code': rule({
    step: 'scripts', group: 'open', severity: 'medium', area: 'application', effort: 'hours',
    title: (p) => `Your website uses an old ${p.place} with known weaknesses`,
    why: (p) => `You have version ${nth(p, 0)}. There ${nth(p, 2) === '1' ? 'is 1 published weakness' : `are ${nth(p, 2, 'several')} published weaknesses`} in it, so anyone can read how to use ${nth(p, 2) === '1' ? 'it' : 'them'}. Some may not apply to how you use it.`,
    fix: (p) => [nth(p, 1) ? `Update ${p.place} to ${nth(p, 1)} or later.` : `Update ${p.place} to its newest version.`, 'Try the website on a test copy first.', 'Publish it, and we’ll look again.'],
    ask: (p) => `My website uses ${plain(p.place, 'a library')} ${plain(nth(p, 0), '')}, which has published security weaknesses. Update it to ${plain(nth(p, 1), 'the newest version')} or later, fix anything the update breaks, and run the tests. ${careful}`,
  }),

  /* ---------- The database ---------- */
  'table-open': rule({
    step: 'data', group: 'open', severity: 'critical', area: 'application', effort: 'hours',
    title: (p) => `Strangers can read your “${p.place}” table`,
    why: () => 'We asked your database for it without signing in, using only what your website gives every visitor, and it said yes. We didn’t look at what’s in it. If it holds information about people, the law may give you 72 hours to report it.',
    fix: (p) => [`In Supabase, open the ${p.place} table and turn on Row Level Security. Until you add a rule, nobody can read it from the website, so do the next step straight away.`, 'Add rules so that each person can only read and change their own rows.', 'Check every other table the same way. We only see the ones your website’s code names.', 'If it held personal information, read the ICO’s advice on reporting a data breach.'],
    ask: (p) => `In my Supabase project, anyone can read the table ${plain(p.place, 'named in the report')} without signing in. Turn on row level security for it, and add policies so each signed-in person can only read and change their own rows. Show me the SQL and wait for my yes before you run it. Then check every other table the same way. ${careful}`,
  }),
  'tables-public': rule({
    step: 'data', group: 'undone', severity: 'low', area: 'application', effort: 'minutes',
    title: (p) => `Check that ${p.more.length === 1 ? 'this table is' : 'these tables are'} meant to be public: ${listOf(p.more.slice(0, 6))}`,
    why: () => 'Anyone can read them without signing in. That’s right for things like products or blog posts, and wrong for anything about a person.',
    fix: () => ['Open each one in Supabase and look at its columns.', 'If anything in it is private, turn on Row Level Security and add a rule for who may read it.', 'Check that strangers can’t change them. We don’t try that.'],
  }),
  'signup-unconfirmed': rule({
    step: 'data', group: 'undone', severity: 'medium', area: 'authentication', effort: 'minutes',
    title: () => 'People can sign up with somebody else’s email address',
    why: () => 'Your website doesn’t check that a new customer owns the address they type. They can pretend to be somebody else, and fill your database with made-up accounts.',
    fix: () => ['In Supabase, open Authentication, then the Email settings, and turn on Confirm email.', 'Set up your own email service there too, because the built-in one only sends a few an hour.'],
  }),
  'database-open': rule({
    step: 'data', group: 'open', severity: 'critical', area: 'application', effort: 'hours',
    title: () => 'Anyone can read your whole Firebase database',
    why: () => 'We asked for it without signing in, and it said yes. We didn’t look at what’s in it. If it holds information about people, the law may give you 72 hours to report it.',
    fix: () => ['In the Firebase console, open Realtime Database, then Rules.', 'If it says ".read": true, change it so that people have to be signed in and can only reach their own part.', 'If it held personal information, read the ICO’s advice on reporting a data breach.'],
    ask: () => `Anyone can read my whole Firebase Realtime Database without signing in. Write rules so that each signed-in person can only read and write their own part, and everything else is refused. Show me the rules before you publish them. ${careful}`,
  }),
  'collection-open': rule({
    step: 'data', group: 'open', severity: 'critical', area: 'application', effort: 'hours',
    title: (p) => `Strangers can read your “${p.place}” collection`,
    why: () => 'We asked Firestore for it without signing in, using only what your website gives every visitor, and it said yes. We didn’t look at what’s in it. If it holds information about people, the law may give you 72 hours to report it.',
    fix: () => ['In the Firebase console, open Firestore Database, then Rules.', 'Look for “allow read: if true”, or a date that lets everyone in, and change it so that people can only reach their own documents.', 'If it held personal information, read the ICO’s advice on reporting a data breach.'],
    ask: (p) => `Anyone can read the Firestore collection ${plain(p.place, 'named in the report')} without signing in. Write rules so that each signed-in person can only read and write their own documents, and everything else is refused. Show me the rules before you publish them. ${careful}`,
  }),

  /* ---------- Other addresses ---------- */
  'abandoned-address': rule({
    step: 'addresses', group: 'open', severity: 'high', area: 'ownership', effort: 'minutes',
    title: (p) => `${p.place} points at something that’s gone`,
    why: (p) => `It still leads to ${nth(p, 0, 'another service')}, which says nothing’s there. On some services anyone can claim it, and put up a page of their own at your address.`,
    fix: (p) => [`Where your domain’s records are kept, delete the record for ${p.place}.`, 'If you still need it, set it up again in the service it points to.', 'Delete the record first next time you close something.'],
  }),
  'test-open': rule({
    step: 'addresses', group: 'open', severity: 'medium', area: 'application', effort: 'minutes',
    title: (p) => `${p.place} looks private, and anyone can open it`,
    why: () => 'Test copies and admin pages are usually less protected than the real thing, and often use real customer information.',
    fix: () => ['If you don’t need it, take it down and delete its record.', 'If you do, put a password in front of it.', 'Check it doesn’t use your live database.'],
  }),
  'new-address': rule({
    step: 'addresses', group: 'open', severity: 'low', area: 'ownership', effort: 'minutes',
    title: (p) => `${p.place} is new`,
    why: () => 'It wasn’t there when we first looked. It’s usually something you or your developer has just set up. If nobody did, somebody else can change your domain’s records.',
    fix: () => ['If this was you or your developer, tell us below and we’ll remember it.', 'If it wasn’t, sign in where your domain’s records are kept, change your password and delete the record.'],
  }),
  'dead-addresses': rule({
    step: 'addresses', group: 'broken', severity: 'low', area: 'ownership', effort: 'minutes',
    title: (p) => `${plural(p.more.length, 'address', 'addresses')} under your domain ${p.more.length === 1 ? 'doesn’t' : 'don’t'} open`,
    why: (p) => `${listOf(p.more.slice(0, 8))} ${p.more.length === 1 ? 'still has a record, but nothing answers' : 'still have records, but nothing answers'}. Forgotten addresses are where problems start.`,
    fix: () => ['If you don’t need them, delete their records where your domain’s records are kept.', 'If one should be working, find out why it isn’t.'],
  }),

  /* ---------- Pages and links ---------- */
  'dead-links': rule({
    step: 'links', group: 'broken', severity: 'medium', area: 'application', effort: 'minutes',
    title: (p) => `${plural(p.more.length, 'link')} on your home page ${p.more.length === 1 ? 'doesn’t' : 'don’t'} work`,
    why: () => 'Visitors who follow them get an error.',
    fix: (p) => [`These don’t open: ${listOf(p.more.slice(0, 10))}.`, 'Put the page back, or take the link away.'],
    ask: (p) => `These links on my home page don’t work: ${p.more.map((x) => plain(x, '')).filter(Boolean).slice(0, 10).join(', ')}. For each one, tell me whether the page is missing or the link is wrong, then fix it. ${careful}`,
  }),
} satisfies Record<string, Rule>;

export type RuleId = keyof typeof RULES;
export const RULE_IDS = Object.keys(RULES) as RuleId[];
export const isRule = (id: string): id is RuleId => Object.hasOwn(RULES, id);
/** Looked up by a plain name, because each rule only mentions the parts it uses. */
export const ruleOf = (p: Pick<Problem, 'rule'>): Rule => RULES[p.rule];

/** Something that has to be answered with "that was us", not fixed. */
export const ASKS_WHO: RuleId[] = ['nameservers-changed', 'mail-changed', 'sent-away', 'new-address'];
/** Things that can put themselves right in a few minutes. Seen once by the daily watch, they're looked at again before anybody is told. */
export const CAN_PASS: RuleId[] = ['no-address', 'mail-dead', 'site-down', 'page-error', 'bad-certificate', 'sent-away'];

export const wordsFor = (p: Problem, host: string) => {
  const r = ruleOf(p);
  return { title: r.title(p, host), why: r.why(p, host), fix: r.fix(p, host), ask: r.ask?.(p, host) ?? null, effort: r.effort, group: r.group, area: r.area };
};
