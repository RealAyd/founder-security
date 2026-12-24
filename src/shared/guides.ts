import type { CheckId } from './assessment/checks.ts';

export type GuideBlock = { p: string } | { list: string[] } | { steps: string[] } | { warn: string };
export type GuideSection = { title: string; blocks: GuideBlock[]; read?: { label: string; url: string }[] };
export type Guide = {
  slug: string;
  title: string;
  /** For search results and link previews. */
  description: string;
  /** The answer, for someone who reads nothing else. */
  short: string;
  reviewed: string;
  check: CheckId;
  sections: GuideSection[];
};

export const GUIDES: Guide[] = [
  {
    slug: 'secure-an-ai-built-app',
    title: 'How to secure an application you built with AI',
    description: 'A practical order of work for founders who built an app with Lovable, Replit, Bolt, Cursor or Claude: control, sign-in, keys, customer data, backups, review.',
    short: 'Take control of the accounts first, then protect how you sign in, then replace exposed keys, then check that customers cannot see each other’s data. Get a person to review it before you handle anything sensitive.',
    reviewed: '2026-12-24',
    check: 'founder-security',
    sections: [
      {
        title: 'Why the order matters',
        blocks: [
          { p: 'Most advice about AI-built applications starts with the code. The code matters, but if somebody else holds your hosting account, or your email has no second step at sign-in, perfect code will not save you. Start with whatever could lose you everything in one go.' },
          { p: 'AI tools are good at making something that works when you use it as intended. They are not thinking about somebody who uses it in a way you did not intend. That gap is where most of this work sits.' },
        ],
      },
      {
        title: 'Take control of the accounts',
        blocks: [
          { steps: [
            'List the six accounts that run the business: domain, hosting, source code, database, payments and email.',
            'For each one, sign in yourself. If you cannot, or the account is in someone else’s name, put that at the top of your list.',
            'Turn on two-step sign-in for all six, starting with email. Whoever controls your email can reset most of your other passwords.',
          ] },
        ],
        read: [{ label: 'National Cyber Security Centre: top tips for staying secure online', url: 'https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online' }],
      },
      {
        title: 'Find the keys and replace the exposed ones',
        blocks: [
          { p: 'A key is a password that one computer uses to talk to another. While building, you may have pasted keys into an AI chat, a message or the code itself. Treat each of those as seen by someone else.' },
          { p: 'Moving a key somewhere safe does not cancel the old copies. Create a new key at the provider, switch your application to it, check everything still works, and then cancel the old one.' },
        ],
        read: [
          { label: 'Stripe: which keys are safe to expose', url: 'https://docs.stripe.com/keys' },
          { label: 'GitHub: removing sensitive data from a repository', url: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository' },
        ],
      },
      {
        title: 'Check customers cannot see each other’s data',
        blocks: [
          { p: 'This is the fault that does the most damage, because it affects everyone at once. You can do a basic test without reading any code.' },
          { steps: [
            'Create two customer accounts with different email addresses and put different information in each.',
            'Sign in as the first and open a page that shows its own record. Copy the web address.',
            'Sign in as the second in a private window and open that same address.',
            'If you can see the first customer’s record, stop and get it fixed before anyone else signs up.',
          ] },
          { warn: 'Passing this test does not prove the application is safe. It only means the most obvious way in is shut.' },
        ],
        read: [
          { label: 'Supabase: row level security', url: 'https://supabase.com/docs/guides/database/postgres/row-level-security' },
          { label: 'Firebase: security rules', url: 'https://firebase.google.com/docs/rules/basics' },
        ],
      },
      {
        title: 'Make sure you could recover',
        blocks: [
          { p: 'Find out whether your database is backed up on the plan you pay for, and then restore a copy somewhere harmless to see that it works. Do this before you have customers, while a mistake costs nothing.' },
        ],
      },
      {
        title: 'Have a person look at it',
        blocks: [
          { p: 'Automatic scanners find known patterns. They cannot tell that a discount code should only work once, or that a manager should not see payroll. If you take payments or hold information people would not want shared, pay someone qualified to review it, agree what they will and will not look at, and ask for the evidence behind each finding.' },
        ],
        read: [{ label: 'OWASP: the ten most common application security risks', url: 'https://owasp.org/projects/top-ten' }],
      },
    ],
  },
  {
    slug: 'before-you-launch-a-lovable-app',
    title: 'What to check before you launch a Lovable app',
    description: 'Before real customers use your Lovable app: run its security checks, test access between accounts, protect your keys, sort out backups and own the code.',
    short: 'Run Lovable’s own security checks and fix what they find. Then test with two accounts that one customer cannot open another’s data, copy the code to your own GitHub, and make sure you have a backup you have tried restoring.',
    reviewed: '2026-12-24',
    check: 'launch-readiness',
    sections: [
      {
        title: 'Start with Lovable’s own checks',
        blocks: [
          { p: 'Lovable has a Security view in each project. Open it, run the checks and work through what they report. Lovable is clear about the limits: its checks find common problems, but cannot guarantee the app is secure or replace a full review.' },
          { p: 'When you accept an automatic fix, test the feature it touched. Tightening who can read a table can also stop the right people reading it.' },
        ],
        read: [{ label: 'Lovable: security features', url: 'https://docs.lovable.dev/features/security' }],
      },
      {
        title: 'Test it as two different customers',
        blocks: [
          { p: 'Sign up twice. Put something recognisable in each account, then try to open the first account’s pages while signed in as the second. Try the pages only an administrator should see as well.' },
          { p: 'If your app uses Supabase, every table that customers can reach needs row level security switched on, with rules for who may read, add, change and delete. Supabase warns that a table without it can be read and changed by any role that has been granted access.' },
        ],
        read: [{ label: 'Supabase: row level security', url: 'https://supabase.com/docs/guides/database/postgres/row-level-security' }],
      },
      {
        title: 'Know which keys are allowed to be public',
        blocks: [
          { p: 'Some keys are meant to be seen. A Supabase publishable key and a Stripe publishable key can both appear in a web page. Their secret partners cannot. A Supabase secret key bypasses row level security completely, so anyone holding it can read everything.' },
          { p: 'If you have ever pasted a secret key into the chat while building, replace it before launch.' },
        ],
        read: [
          { label: 'Supabase: API keys', url: 'https://supabase.com/docs/guides/getting-started/api-keys' },
          { label: 'Stripe: API keys', url: 'https://docs.stripe.com/keys' },
        ],
      },
      {
        title: 'Keep a copy of the code that you control',
        blocks: [
          { p: 'Connect the project to a GitHub account in your business’s name, not a contractor’s. You then have the complete history if you ever change tools or bring in a developer.' },
        ],
      },
      {
        title: 'Sort out backups before there is anything to lose',
        blocks: [
          { p: 'Supabase makes daily backups on its paid plans. On the free plan it recommends that you export your data regularly yourself. Database backups also leave out uploaded files, so if customers send you documents or photos, those need a separate copy.' },
        ],
        read: [{ label: 'Supabase: database backups', url: 'https://supabase.com/docs/guides/platform/backups' }],
      },
      {
        title: 'Before you take the first payment',
        blocks: [
          { list: [
            'The payment account is in the business’s name, with two-step sign-in on.',
            'You have made a real payment and a refund, not only a test one.',
            'You have written down what personal information you collect and why.',
            'You know who to call, and what you would switch off first, if something goes wrong on a weekend.',
          ] },
        ],
      },
    ],
  },
  {
    slug: 'protect-a-saas-business',
    title: 'How a small team can protect a SaaS business',
    description: 'A calm, realistic security routine for a small software business: accounts, access, keys, backups, and what to do when something goes wrong.',
    short: 'Protect the accounts that could end the business, give each person their own sign-in with only what they need, replace keys when people leave, test your backups twice a year, and write down what you would do on a bad day.',
    reviewed: '2026-12-24',
    check: 'founder-security',
    sections: [
      {
        title: 'Decide what would actually stop you',
        blocks: [
          { p: 'You cannot protect everything equally. Ask which accounts would stop the business tomorrow if they vanished. For most software businesses it is a short list: the domain, email, hosting, the database, the code and payments. Give those your best protection and accept “good enough” elsewhere.' },
        ],
      },
      {
        title: 'Give each person their own way in',
        blocks: [
          { p: 'Shared logins feel efficient until somebody leaves. You cannot tell who did what, and you cannot remove one person without disrupting the rest.' },
          { list: [
            'Invite people through each service’s team settings instead of sharing a password.',
            'Start with the lowest level of access that lets them do the job.',
            'Give contractors an end date on the day they start.',
            'Look through the list every three months. It takes ten minutes.',
          ] },
        ],
      },
      {
        title: 'Look after your keys',
        blocks: [
          { p: 'Keep application keys in your hosting provider’s settings, never in the code. Use separate keys for testing and for the real thing, and use a restricted key where the provider offers one. If a limited key leaks, the damage is limited too.' },
        ],
        read: [{ label: 'Stripe: restricted keys', url: 'https://docs.stripe.com/keys' }],
      },
      {
        title: 'Practise recovery',
        blocks: [
          { p: 'A backup you have never restored is a hope. Twice a year, restore the latest one into a test environment, time how long it takes and note what was missing. While you are there, check that a second person could do it without you.' },
        ],
      },
      {
        title: 'Know what you will do when something goes wrong',
        blocks: [
          { steps: [
            'Stop it getting worse: switch off the affected feature or key. Do not delete anything yet.',
            'Write down what you saw and when. Memory is unreliable under stress.',
            'Work out whose information was affected.',
            'In the UK, if people are likely to be at risk, tell the Information Commissioner’s Office within 72 hours of finding out. You do not need the full story before you report it.',
            'Tell the people affected in plain language if the risk to them is high.',
          ] },
          { p: 'Keep a record of every personal data breach, including the ones you decide not to report.' },
        ],
        read: [
          { label: 'ICO: how to respond to a personal data breach', url: 'https://ico.org.uk/for-organisations/advice-for-small-organisations/personal-data-breaches/72-hours-how-to-respond-to-a-personal-data-breach/' },
          { label: 'National Cyber Security Centre: guide for small organisations', url: 'https://www.ncsc.gov.uk/collection/small-organisations-guide-to-cyber-security' },
        ],
      },
    ],
  },
  {
    slug: 'change-developers-securely',
    title: 'How to change app developers without losing control',
    description: 'Changing developers? The order to do it in, what to get in writing, and how to avoid being locked out of your own application.',
    short: 'Move everything into accounts you own first. Bring the new developer in second. Remove the old one last. Doing it in any other order risks locking yourself out.',
    reviewed: '2026-12-24',
    check: 'developer-departure',
    sections: [
      {
        title: 'Do it in this order',
        blocks: [
          { steps: [
            'Own it. Make sure the domain, hosting, code, database and any app store listing are in accounts your business controls, and that you can sign in to each one.',
            'Copy it. Take a fresh backup of the database and confirm the latest code is in your own account.',
            'Bring in the new developer with their own sign-ins and an end date.',
            'Ask them to make one small change and release it. If they can do that, they have what they need.',
            'Remove the outgoing developer from every service, then replace every shared password and key.',
          ] },
          { warn: 'If the relationship has broken down, do the first two steps before you say anything. It is reasonable to secure your own accounts, and it protects both of you from a later argument about who did what.' },
        ],
      },
      {
        title: 'Check that you own the code',
        blocks: [
          { p: 'In the UK, paying a freelancer does not automatically make you the owner of what they wrote. A freelancer usually keeps the copyright unless your contract says otherwise, and a transfer has to be in writing and signed.' },
          { p: 'If your agreement does not mention it, ask for a short signed assignment as part of the handover. It is much easier to get while you still have an invoice to pay. If there is any disagreement, speak to a solicitor.' },
        ],
        read: [{ label: 'GOV.UK: ownership of copyright works', url: 'https://www.gov.uk/guidance/ownership-of-copyright-works' }],
      },
      {
        title: 'Ask the outgoing developer for these',
        blocks: [
          { list: [
            'How to run the application on a new computer.',
            'How to release a change, step by step.',
            'The name of every key and setting it needs, without the values.',
            'Anything that runs on its own, such as overnight jobs.',
            'Known faults and half-finished work.',
            'Which services they pay for on your behalf.',
          ] },
        ],
      },
      {
        title: 'Keep it civil',
        blocks: [
          { p: 'Most developers want a clean ending as much as you do. Agree a date, pay for the handover time, and confirm in writing when each part is finished. You may need to ask them a question in six months.' },
        ],
      },
    ],
  },
  {
    slug: 'organise-business-passwords',
    title: 'How to organise your business passwords',
    description: 'Move business passwords out of notes, browsers and chats into a password manager, in an order that will not lock you out.',
    short: 'Choose one password manager, protect it with two-step sign-in, move your six most important accounts first, and change any password that has ever been shared or written down.',
    reviewed: '2026-12-24',
    check: 'credential-hygiene',
    sections: [
      {
        title: 'Choose one place',
        blocks: [
          { p: 'Pick an established password manager and use its business plan if other people need access. The best choice is the one your team will actually use. What matters is that you can share an entry with one person, take it back, and recover the account if you lose your phone.' },
          { p: 'Nobody helping you with this ever needs your master password. Not us, not a consultant, not the provider’s support team.' },
        ],
      },
      {
        title: 'Move the important accounts first',
        blocks: [
          { steps: [
            'Set up the password manager and turn on two-step sign-in for it.',
            'Write its emergency details on paper and keep them somewhere that is not your desk.',
            'Add your email account. Sign out, then sign back in using the saved copy.',
            'Do the same for your domain, hosting, code, database and payments.',
            'Add everything else as you use it over the next few weeks.',
          ] },
        ],
      },
      {
        title: 'Change what has been exposed',
        blocks: [
          { p: 'This is the step people miss. If a password was ever emailed, sent in a chat, kept in a shared document or known by someone who has left, putting it in a password manager does not make it safe. The old copies still work. Change the password, then store the new one.' },
        ],
      },
      {
        title: 'Then tidy up',
        blocks: [
          { p: 'Once the new password works everywhere, remove the old copies from notes, spreadsheets and your browser. Check twice before you delete a document that holds anything else. There is no hurry once the old password no longer works.' },
        ],
        read: [{ label: 'National Cyber Security Centre: top tips for staying secure online', url: 'https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online' }],
      },
    ],
  },
  {
    slug: 'protect-api-keys',
    title: 'How to protect your business’s API keys',
    description: 'What API keys are, which ones can be public, where to keep the rest, and exactly what to do if one has leaked.',
    short: 'Keep secret keys on the server in your hosting settings, never in code, chats or a web page. If one has been exposed, replace it straight away. Deleting the message is not enough.',
    reviewed: '2026-12-24',
    check: 'credential-hygiene',
    sections: [
      {
        title: 'What a key can do',
        blocks: [
          { p: 'An API key lets a program act as you. Someone with your payment provider’s secret key may be able to issue refunds. Someone with your AI provider’s key can run up a bill. Stripe warns that if a full-access key is exposed, your entire account is at risk.' },
        ],
        read: [{ label: 'Stripe: protecting your keys', url: 'https://docs.stripe.com/keys' }],
      },
      {
        title: 'Some keys are meant to be public',
        blocks: [
          { p: 'Providers often give you two. The publishable one identifies your account and can appear in a web page. The secret one can do real things and must stay on a server you control. If you are unsure which you have, the provider’s documentation will say, and its name or first few letters usually give it away.' },
        ],
        read: [{ label: 'Supabase: publishable and secret keys', url: 'https://supabase.com/docs/guides/getting-started/api-keys' }],
      },
      {
        title: 'If a key has leaked',
        blocks: [
          { steps: [
            'Create a new key at the provider.',
            'Put the new one in your hosting settings and restart or redeploy the application.',
            'Check the feature that uses it still works.',
            'Cancel the old key.',
            'Look at the provider’s activity log and your bill for anything you do not recognise.',
          ] },
          { p: 'If money or customer data is at stake, cancel the old key first and accept a short interruption.' },
          { p: 'GitHub gives the same advice for keys committed to code. Cancel or replace the key first. Once it no longer works, you usually do not need to rewrite the history.' },
        ],
        read: [
          { label: 'GitHub: removing sensitive data', url: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository' },
          { label: 'OpenAI: API key safety', url: 'https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety' },
          { label: 'Claude: keeping API keys safe', url: 'https://support.claude.com/en/articles/9767949-api-key-best-practices-keep-your-keys-safe-and-secure' },
        ],
      },
      {
        title: 'Keep a list without the values',
        blocks: [
          { p: 'Write down what each key is for, which account it belongs to, where it is used and when you last replaced it. Never write the key itself. That list turns a frightening afternoon into a dull one.' },
          { p: 'When you work with an AI coding tool, give it the name of the setting and let it read the value from your environment. It almost never needs to see the key.' },
        ],
      },
    ],
  },
  {
    slug: 'after-a-developer-leaves',
    title: 'What to secure after a developer leaves',
    description: 'A developer has left. What to check today, this week and this month so your application, data and accounts stay under your control.',
    short: 'Today, make sure you can sign in to everything and remove their access. This week, replace every shared password and key. This month, check that someone else can run and release the application.',
    reviewed: '2026-12-24',
    check: 'developer-departure',
    sections: [
      {
        title: 'Today',
        blocks: [
          { steps: [
            'Sign in to your domain, hosting, code, database, payment and email accounts yourself. Fix anything you cannot reach before you remove anyone.',
            'Take a backup of the database.',
            'Remove the developer from each service’s team settings.',
            'End any open sessions, if the service lets you.',
          ] },
          { warn: 'Check who owns an account before you remove its administrator. On some services, removing the only owner can leave nobody in charge.' },
        ],
      },
      {
        title: 'This week',
        blocks: [
          { p: 'Removing someone from a team does not change a password they know or a key they copied. Replace anything shared: the database password, payment and email keys, server access, and the shared social media login.' },
          { list: [
            'Look for personal access tokens and deploy keys they created. These can outlive their account access.',
            'Check for email forwarding rules on shared mailboxes.',
            'Check the recovery email and phone number on each essential account.',
          ] },
        ],
      },
      {
        title: 'This month',
        blocks: [
          { p: 'Ask someone else to run the application on their own computer and release one small change. Whatever they get stuck on is what was only ever in the developer’s head. Write it down.' },
        ],
      },
      {
        title: 'If they left on bad terms',
        blocks: [
          { p: 'Do the replacements on the same day and look at recent activity in each service. Keep a dated note of what you did. If you find access you did not authorise, keep the evidence, and speak to a solicitor before you contact them.' },
          { p: 'In England, Wales and Northern Ireland you can report cyber crime to Report Fraud. In Scotland, call Police Scotland on 101.' },
        ],
        read: [{ label: 'Report Fraud', url: 'https://www.reportfraud.police.uk/reporting-a-fraud/' }],
      },
    ],
  },
  {
    slug: 'prepare-a-technical-handover',
    title: 'How to prepare a technical handover',
    description: 'What a developer should hand over, how to check it is complete when you are not technical, and what to put in writing.',
    short: 'A good handover lets a stranger run, change, release and repair your application. Test it by asking someone new to do exactly that while the first developer is still around.',
    reviewed: '2026-12-24',
    check: 'digital-ownership',
    sections: [
      {
        title: 'What to ask for',
        blocks: [
          { list: [
            'The source code with its full history, in your account.',
            'Instructions to run it on a new computer.',
            'Instructions to release a change and to undo one.',
            'A list of every service it uses, who owns each account and roughly what it costs.',
            'The name and purpose of every key and setting, without the values.',
            'Where backups are kept and how to restore one.',
            'What is unfinished, fragile or known to be wrong.',
            'Which parts were written by AI tools and have not been reviewed.',
          ] },
        ],
      },
      {
        title: 'How to check it when you are not technical',
        blocks: [
          { p: 'You do not need to understand the code. You need to see it work. Sit with the developer on a video call and watch them do three things from the written instructions alone: start the application on a clean computer, release a tiny visible change, and restore a backup to a test environment.' },
          { p: 'If they have to stop and remember something, it is missing from the document. Ask them to add it there and then.' },
        ],
      },
      {
        title: 'Hand over keys properly',
        blocks: [
          { p: 'Do not accept a document full of passwords. Ask the developer to add them to your password manager, or enter new ones yourself while they guide you. Replace them once the handover is finished.' },
        ],
      },
      {
        title: 'Put the ending in writing',
        blocks: [
          { p: 'Record what was handed over, who owns the code, when access ends, and that customer data has been deleted from their devices. In the UK, a transfer of copyright only counts if it is in writing and signed.' },
        ],
        read: [{ label: 'GOV.UK: ownership of copyright works', url: 'https://www.gov.uk/guidance/ownership-of-copyright-works' }],
      },
    ],
  },
];

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug);
