import { plural } from '../dates.ts';

/**
 * The personal check: seven things a stranger could learn or use, and what to do about each. Only the ids of the
 * steps somebody has finished are ever kept. What they found stays with them.
 */
export type Link = { label: string; url: string };
/** Something on the page that helps with a step. */
export type Tool = 'leaks' | 'companies' | 'searches' | 'letter';
export type Step = { id: string; title: string; why: string; how: string[]; links?: Link[]; tool?: Tool; /** Words to paste into a search box. */ paste?: { text: string; what: string } };
export type Part = { id: PartId; label: string; title: string; intro: string; steps: Step[] };
export type PartId = 'email' | 'passwords' | 'home' | 'accounts' | 'money' | 'pictures' | 'phone';

/** Every fact and address here was read on the page it links to in December 2026. `npm run check-links` says which have moved since. */
export const PARTS: Part[] = [
  {
    id: 'email', label: 'Your email', title: 'Your email addresses',
    intro: 'Whoever can read your email can reset the password on almost everything else you have. So this comes first.',
    steps: [
      { id: 'leaks', tool: 'leaks', title: 'See which hacked companies had your address',
        why: 'When a company’s hacked, its customers’ details get passed around for years. Knowing which ones had yours tells you which passwords to change.',
        how: ['Look up each address you use, and any old ones you remember.', 'If something comes up, search for that company under “Accounts you’ve forgotten” below. It tells you what was taken and what to do.'],
        links: [{ label: 'Look up an address on Have I Been Pwned', url: 'https://haveibeenpwned.com/' }] },
      { id: 'mailbox-lock', title: 'Turn on two-step sign-in for your email',
        why: 'It’s a second check after your password. With it on, a stolen password isn’t enough to get in.',
        how: ['Choose a passkey or an app if you’re given the choice. Codes sent by text are easier to steal.', 'Save the backup codes somewhere that isn’t your phone.'],
        links: [{ label: 'Gmail and Google', url: 'https://support.google.com/accounts/answer/185839' }, { label: 'Outlook and Microsoft', url: 'https://support.microsoft.com/en-us/accounts-billing/security/how-to-use-two-step-verification-with-your-microsoft-account' }] },
      { id: 'mailbox-quiet', title: 'Check nobody else is reading it',
        why: 'Somebody who got in once can have your email sent on to them, and that carries on after you’ve changed the password.',
        how: ['Look in your email’s settings for forwarding, and remove any address you don’t know.', 'Look at the list of devices that are signed in, and sign out of any that isn’t yours.'],
        links: [{ label: 'Forwarding in Gmail', url: 'https://support.google.com/mail/answer/10957?hl=en-GB' }, { label: 'Devices signed in to Google', url: 'https://support.google.com/accounts/answer/3067630?hl=en-GB' }] },
    ],
  },
  {
    id: 'passwords', label: 'Your passwords', title: 'Your passwords',
    intro: 'We’ll never ask you for one, and nothing here needs you to type one in.',
    steps: [
      { id: 'saved', title: 'Let your phone or browser check the ones it remembers',
        why: 'It already has them, so it can tell you which have leaked, which are weak and which you’ve used twice.',
        how: ['On an Android phone or in Chrome, open Google’s Password Checkup.', 'On an iPhone, iPad or Mac, open the Passwords app, then Security.'],
        links: [{ label: 'Google Password Checkup', url: 'https://support.google.com/accounts/answer/9457609' }, { label: 'Apple’s Passwords app', url: 'https://support.apple.com/en-gb/guide/iphone/iphd5d8daf4f/ios' }] },
      { id: 'reused', title: 'Change any you’ve used in more than one place',
        why: 'If one company loses it, somebody will try it everywhere else.',
        how: ['Start with your email, then your bank, then anything with a card saved in it.', 'Let a password manager make the new ones and remember them. For the one or two you have to know by heart, put three random words together.'],
        links: [{ label: 'Three random words, from the National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online/three-random-words' }] },
      { id: 'passkeys', title: 'Use a passkey wherever you’re offered one',
        why: 'A passkey is your fingerprint, face or device PIN in place of a password. There’s no password to steal, and a fake website can’t use it.',
        how: ['Look under Security or Sign-in in your accounts’ settings.', 'Add one on two devices if you can, so losing your phone doesn’t lock you out.'] },
    ],
  },
  {
    id: 'home', label: 'Your name and home', title: 'Your name and where you live',
    intro: 'This is what somebody needs to find you, or to sound convincing when they call.',
    steps: [
      { id: 'search', tool: 'searches', title: 'Search for yourself the way a stranger would',
        why: 'You can’t take something down until you know it’s there.',
        how: ['Use a private window, so you see what a stranger sees and not what’s been chosen for you. On a computer, right-click a search to open it in one. On a phone, copy the words and paste them in.', 'Keep a note of any page that shows more than you’d like. The steps below are for getting it taken down.'] },
      { id: 'letter', tool: 'letter', title: 'Ask a website to delete what it shows about you',
        why: 'In the UK you have the right to ask, and they have a month to answer. They can say no in some cases, such as news and official records, but they have to tell you why.',
        how: ['Fill this in for each page, then send it to the address in the website’s privacy notice.'] },
      { id: 'google', title: 'Ask Google to stop showing it',
        why: 'The page is still there, but most people will never find it.',
        how: ['Use the form for pages that show your personal details. You don’t need a Google account.', 'If you have one, “Results about you” can look out for new ones. Google doesn’t offer it everywhere.'],
        links: [{ label: 'Google’s removal form', url: 'https://support.google.com/websearch/contact/content_removal_form' }, { label: 'Results about you', url: 'https://support.google.com/websearch/answer/12719076' }] },
      { id: 'open-register', title: 'Take your name off the open register',
        why: 'It’s the version of the electoral register that anybody can buy, with your name and address in it.',
        how: ['Opt out on the register to vote service, or ask your local electoral registration office.', 'You can still vote. It only takes you out of the copy that’s for sale.'],
        links: [{ label: 'Opt out of the open register', url: 'https://www.gov.uk/electoral-register/opt-out-of-the-open-register' }, { label: 'Find your electoral registration office', url: 'https://www.gov.uk/contact-electoral-registration-office' }] },
      { id: 'people-sites', title: 'Ask 192.com to take you off',
        why: 'It lists people in the UK by name and address.',
        how: ['Use its removal form, called C01. You can ask for yourself and your close family.', 'Leave the open register as well, or you can turn up again.'],
        links: [{ label: '192.com’s removal form', url: 'https://www.192.com/c01/new-request/' }] },
      { id: 'company-records', title: 'Get your home address off Companies House',
        why: 'If you’ve ever been a director, your record’s public, and old documents can show your home address and your signature.',
        how: ['Look yourself up, and open the documents filed when you joined or moved.', 'Form SR01 takes a home address off. It cost £34 for each document in December 2026. If your home is the company’s registered office, move that first.', 'The month and year you were born will always show.'],
        links: [{ label: 'What you can remove, and how', url: 'https://www.gov.uk/guidance/removing-your-home-address-from-the-companies-house-register' }, { label: 'Form SR01', url: 'https://www.gov.uk/government/publications/apply-to-remove-your-personal-details-from-the-companies-house-register-sr01' }] },
      { id: 'property', title: 'Put an alert on your home, if you own it',
        why: 'HM Land Registry will email you when there’s certain activity on it, such as somebody taking out a mortgage.',
        how: ['Sign up for Property Alert. It’s free, for up to 10 properties in England and Wales.'],
        links: [{ label: 'Property Alert', url: 'https://www.gov.uk/guidance/property-alert' }] },
    ],
  },
  {
    id: 'accounts', label: 'Your old accounts', title: 'Accounts you’ve forgotten',
    intro: 'Every account you don’t use is one more company that can lose your details.',
    steps: [
      { id: 'hacked', tool: 'companies', title: 'See whether a company you’ve used was hacked',
        why: 'Try the shops, apps and forums you signed up to years ago.',
        how: [] },
      { id: 'inbox', title: 'Find old accounts in your own email',
        why: 'Your inbox remembers what you signed up for, even when you don’t.',
        how: ['Paste this into the search box in Gmail.', 'In other email, search for “welcome”, “verify your email” and “confirm your account”, one at a time.'],
        paste: { what: 'this search', text: '{subject:welcome subject:"verify your email" subject:"confirm your account"} older_than:1y' } },
      { id: 'connected', title: 'Cut off apps you signed in to with Google, Apple or Facebook',
        why: 'An app you tried once may still be able to see your name, your email address or more.',
        how: ['Go through each list and remove anything you don’t use.'],
        links: [{ label: 'Google', url: 'https://support.google.com/accounts/answer/14012355?hl=en-GB' }, { label: 'Apple', url: 'https://support.apple.com/en-gb/102571' }, { label: 'Facebook', url: 'https://www.facebook.com/help/218345114850283' }] },
      { id: 'close', title: 'Close the ones you don’t need',
        why: 'Taking an app off your phone doesn’t close the account. The company still has your details.',
        how: ['Take out any saved card first.', 'Look for “delete account” in the settings.', 'If there isn’t one, use the letter under “Your name and where you live”. The right to ask is the same.'] },
    ],
  },
  {
    id: 'money', label: 'Your cards and credit', title: 'Your cards and credit',
    intro: 'We never ask for a card number, and we can’t see your bank or your credit file. These are the places that can.',
    steps: [
      { id: 'cards', title: 'See who has your card',
        why: 'A company that keeps your card can lose it.',
        how: ['Start with your bank’s app. Some show every company that has your card.', 'Then look at automatic payments in PayPal, and subscriptions on your phone.', 'Cancel what you don’t use, and take your card out of shops you rarely visit.'],
        links: [{ label: 'PayPal’s automatic payments', url: 'https://www.paypal.com/myaccount/autopay/' }, { label: 'Subscriptions on an iPhone', url: 'https://support.apple.com/en-gb/118428' }, { label: 'Subscriptions on Android', url: 'https://support.google.com/googleplay/answer/7018481?hl=en-GB' }] },
      { id: 'credit', title: 'Read your credit reports',
        why: 'If somebody borrows money in your name, this is where it shows.',
        how: ['Ask Experian, Equifax and TransUnion for your statutory credit report. They have to give it to you for free.', 'Look for accounts, searches and addresses you don’t recognise.'],
        links: [{ label: 'Experian', url: 'https://www.experian.co.uk/consumer/statutory-report.html' }, { label: 'Equifax', url: 'https://www.equifax.co.uk/products/credit/statutory-report' }, { label: 'Your right to see it, from Citizens Advice', url: 'https://www.citizensadvice.org.uk/debt-and-money/borrowing-money/how-lenders-decide-whether-to-give-you-credit/' }] },
      { id: 'cifas', title: 'If your ID has been stolen or leaked, ask for extra checks',
        why: 'Cifas can put a warning beside your name, so companies check harder that it’s really you before they lend.',
        how: ['It’s called Protective Registration, and cost £30 for two years in December 2026. It’s for people at a higher risk than most, so you may not need it.'],
        links: [{ label: 'Protective Registration', url: 'https://www.cifas.org.uk/pr' }] },
      { id: 'bank-call', title: 'Know how to reach your bank safely',
        why: 'People who steal money often start by pretending to be your bank.',
        how: ['If a call worries you, hang up and dial 159. It connects you to most UK banks.', 'If money’s gone, tell your bank first, then Report Fraud on 0300 123 2040. In Scotland, call the police on 101.'],
        links: [{ label: 'About 159', url: 'https://stopscamsuk.org.uk/159' }, { label: 'Report Fraud', url: 'https://www.reportfraud.police.uk/' }] },
    ],
  },
  {
    id: 'pictures', label: 'Your pictures', title: 'Your pictures and profiles',
    intro: 'We don’t ask for a photo of you. A search that finds you by your face would find you for anybody else as well.',
    steps: [
      { id: 'signed-out', title: 'Look at your profiles as a stranger',
        why: 'What you see when you’re signed in isn’t what they see.',
        how: ['Open a private window and look at each of your profiles without signing in.', 'Look for your birthday, your street, your children’s school, your number plate, and anything that shows when you’re away.'] },
      { id: 'settings', title: 'Choose who can see what you post',
        why: 'Old posts often stay public after you’ve changed your mind.',
        how: ['The National Cyber Security Centre links to the settings page for each of the big ones.'],
        links: [{ label: 'Social media: how to use it safely', url: 'https://www.ncsc.gov.uk/guidance/social-media-how-to-use-it-safely' }] },
      { id: 'photos', title: 'Find where your photos have been copied',
        why: 'A photo you’ve posted can turn up on a profile that pretends to be you.',
        how: ['Use a photo that’s already online. TinEye looks for copies of that picture, not for your face, and says it never saves what you upload.'],
        links: [{ label: 'TinEye', url: 'https://tineye.com/' }, { label: 'Searching with a picture on Google', url: 'https://support.google.com/websearch/answer/1325808' }] },
    ],
  },
  {
    id: 'phone', label: 'Your phone number', title: 'Your phone number',
    intro: 'If somebody has your number moved to their phone, they get your calls and your codes. It’s called SIM swap fraud.',
    steps: [
      { id: 'codes', title: 'Stop getting sign-in codes by text',
        why: 'A code that’s sent to your number goes to whoever has your number.',
        how: ['Use a passkey or an authenticator app instead. Start with your email and your bank.', 'Never read a code out to somebody who’s called you.'],
        links: [{ label: 'SIM swap fraud, from the National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/blogs/sim-swap-fraud-how-criminals-use-phone-numbers-to-access-your-online-accounts' }] },
      { id: 'signs', title: 'Know the signs that your number’s been taken',
        why: 'The sooner you act, the less they can do.',
        how: ['Your phone loses its signal, or says “SOS only”, somewhere it normally works.', 'You’re told about a SIM change you didn’t ask for, or signed out of accounts for no reason.', 'If that happens, call your mobile provider from another phone straight away. Then change the password on your email, and call your bank.'] },
    ],
  },
];

export const STEPS: ReadonlyMap<string, Step & { part: PartId }> = new Map(PARTS.flatMap((p) => p.steps.map((s) => [s.id, { ...s, part: p.id }] as const)));
export const partOf = (id: PartId) => PARTS.find((p) => p.id === id)!;

/** Which steps have been finished, and when. */
export type Ticks = Partial<Record<string, string>>;
/** Keeps only what we still have words for. */
export const cleanTicks = (value: unknown): Ticks => (typeof value === 'object' && value !== null
  ? Object.fromEntries(Object.entries(value).filter(([id, at]) => STEPS.has(id) && typeof at === 'string' && !Number.isNaN(Date.parse(at)))) : {});

/* ---------- The windows ---------- */

/** Bare: nobody's been through it, so anybody can see in. Half: some of it's done. Drawn: they've been through all of it. Found: something's come up that needs sorting out. */
export type WindowState = 'bare' | 'half' | 'drawn' | 'found';
/** `drawn` is how far across the curtains are, from 0 to 1. */
export type Seen = { state: WindowState; words: string; drawn: number };

/** `found` is how many things have come up that somebody still has to deal with. */
export function seen(part: Part, ticks: Ticks, found = 0): Seen {
  const done = part.steps.filter((s) => ticks[s.id]).length;
  const drawn = done / part.steps.length;
  if (found) return { state: 'found', drawn: 0, words: `${plural(found, 'thing')} to sort out` };
  if (!done) return { state: 'bare', drawn, words: 'Not looked at yet' };
  return drawn < 1 ? { state: 'half', drawn, words: `${done} of ${part.steps.length} done` } : { state: 'drawn', drawn, words: 'You’ve been through this' };
}
export type View = Seen & { part: Part };
/** All seven. Only what's found about an email address is ever counted, because that's the only thing we look up. */
export const views = (ticks: Ticks, found = 0): View[] => PARTS.map((part) => ({ part, ...seen(part, ticks, part.id === 'email' ? found : 0) }));

/* ---------- What it can't do, and what we've left out on purpose ---------- */

export const CANT_SEE = [
  'Accounts under an address, a name or a number you haven’t looked up.',
  'A company that was hacked and hasn’t noticed yet, or hasn’t told anybody.',
  'Some private kinds of website. Have I Been Pwned only tells the owner of an address about those, on its own website.',
  'Pages you have to sign in to or pay for, and groups that only their members can see.',
  'Who already has a copy of something you’ve had taken down.',
];
export const LEFT_OUT: { what: string; why: string }[] = [
  { what: 'Search for you by your face', why: 'If we could find you from a photo, so could anybody who has one. We don’t ask for a picture at all.' },
  { what: 'Look up anybody else', why: 'We only look up an email address once you’ve shown it’s yours. We can’t check a name that way, so we write those searches for you, and you’re the one who runs them.' },
  { what: 'Try your address on other websites, to see where you have an account', why: 'We’d have to pretend to be you, over and over. Your own inbox is a better record, and we show you how to search it.' },
  { what: 'Ask for your date of birth, your passwords or your cards', why: 'We don’t need them for any of this. A list of them is just what a thief is looking for.' },
];
