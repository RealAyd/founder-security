import type { ReactNode } from 'react';
import { brand, team } from '../shared/brand.ts';
import { formatDay } from '../shared/dates.ts';
import { ROLES } from '../shared/model.ts';
import { NEVER } from './home.tsx';
import { Closing, Opening, type Page, Part } from './layout.tsx';

const Pairs = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="pairs">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
const List = ({ items }: { items: string[] }) => <ul className="plain-list">{items.map((x) => <li key={x}>{x}</li>)}</ul>;

/* ---------- How we protect you ---------- */

const protect: Page = {
  path: '/how-we-protect-you',
  title: 'How we protect your information',
  description: 'We never hold your passwords, keys or recovery codes. See exactly what we do hold, who can see it, and how to take it back or delete it.',
  body: (
    <>
      <Opening title="We can’t lose what we never hold" lead="The safest place for your passwords is somewhere we can’t reach. Here’s what we do hold, who can see it, and how to take it back." />
      <Part title="What we never ask for">
        <List items={NEVER} />
        <p>Paste something that looks like a password or key into any box and we stop it before it leaves your browser. Our server checks again and refuses to save it. Those checks recognise most common kinds of key, not all of them, so please don’t rely on them.</p>
      </Part>
      <Part title="What we do hold" tint>
        <p>The names of your accounts, who holds them and how they’re protected. The people you add. Your answers, tasks, notes and approvals. The findings from any review you ask for.</p>
        <p>If you ask us to watch your website: its address, what we found wrong with it, and which companies it relies on. If you use the personal check in the app: the email addresses you’ve added, and which hacked companies had them.</p>
        <p>None of that opens anything. It would still help somebody who wanted to get in, so we treat it as sensitive.</p>
        <Pairs rows={[
          ['Where it’s kept', 'In a database in the European Union. It’s encrypted while it’s stored and while it travels.'],
          ['Taking a copy', 'Download everything whenever you like, from Settings.'],
          ['Deleting it', 'Delete your business and its records go at once. Delete your account and your personal check goes with it. Copies in our database backups are gone within 30 days. Tax law makes us keep a note of anything you bought, without your name.'],
          ['Files', 'We don’t accept uploads, so a document full of passwords can’t end up here by accident.'],
        ]} />
      </Part>
      <Part title="Who can see it">
        <p>The people you invite, as far as the role you give them allows:</p>
        <Pairs rows={Object.values(ROLES).map((r) => [r.label, `${r.can}.`])} />
        <p>Your personal check isn’t part of any business. Nobody you work with can see it, and it isn’t shown to our team.</p>
        <h3>Our own team</h3>
        <p>Nobody here can open your register unless you allow it. You choose one, three or seven days and say what it’s for. Each time somebody looks, it’s written in your own record before anything is shown to them. You can end it at any moment.</p>
        <p>If you ask us for help or a review, our team can see that request and your messages. What a review finds is only for our reviewers and administrators, unless you’ve let our support team look at your records. None of them can see the rest without that.</p>
      </Part>
      <Part title="When we look at a website" tint>
        <p>Anybody can ask us what a visitor to a website already sees. We only go further once our code is on it, which shows that it’s theirs, and we check that it’s still there every time.</p>
        <List items={[
          'We only look. We don’t sign in, guess a password, send a form or change anything.',
          'If a private file is open, we read just enough to be sure it’s real, and keep none of what it says.',
          'If there’s a key in your code, we tell you what kind it is and which file it’s in. We never keep it, show it or try it.',
          'If your database would show customers’ records to a stranger, we tell you which list. We don’t read the records.',
        ]} />
        <p>Without an account, we keep nothing about the website. <a href="/our-checker">More about our checker</a></p>
      </Part>
      <Part title="When you look yourself up">
        <p>You can only look up yourself. We don’t look into an email address until you’ve shown it’s yours, so nobody can use this to look into you.</p>
        <p>We ask two others about it. The address goes to Have I Been Pwned, which knows which companies have been hacked and whose addresses they held. A scrambled form of it goes to Gravatar, which many websites use for profile pictures. We find out which company was hacked and what kind of thing was taken, never what was taken from you.</p>
        <p>Whatever else you type, such as your name or where you’ve lived, stays on your screen. There’s no search by face, and no box for a date of birth, a password or a card.</p>
      </Part>
      <Part title="Signing in" tint>
        <p>There’s no password to steal. You sign in with a passkey, which can’t be guessed or phished, or with a code we send to your email.</p>
        <List items={[
          'You can choose to allow passkeys only, so that somebody in your inbox still can’t get in.',
          'We ask you to confirm it’s you again before anything serious, such as downloading everything or changing who’s in charge.',
          'You can see every device that’s signed in and sign the others out.',
          'Our own staff can only get in with a passkey.',
        ]} />
        <p>Emails from us never name an account, a weakness or what anybody can reach. They only tell you to come and look. An invitation says who sent it and which business it’s for, so that the person knows it’s real.</p>
      </Part>
      <Part title="The AI assistant">
        <p>It explains and suggests. It can’t open, change, send or approve anything, because it has no tools to do that with.</p>
        <p>It’s given the shape of your register: how many accounts, of what kind, and what’s missing. It isn’t given the names of your accounts, people, credentials, websites or findings, or anything from your personal check. What you type to it is sent, so leave names and secrets out.</p>
        <p>The assistant runs on Claude, made by Anthropic. Under its business terms Anthropic can’t train its models on what’s sent. It normally deletes it within 30 days, and may keep anything that breaks its usage rules for longer. We don’t keep your conversations at all.</p>
      </Part>
      <Part title="What isn’t here" tint>
        <List items={['Trackers, advertising or analytics from other companies.', 'Scripts or fonts loaded from anywhere but our own address.', 'A browser extension, or anything to install.', 'A tool that reads your email, chats or files.']} />
      </Part>
      <Part title="If something goes wrong on our side">
        <p>We’ll tell you what happened, what it affected and what to do. We won’t wait until we have every answer. If personal information is at risk, we’ll also tell the Information Commission (ICO) within the 72 hours the law allows.</p>
      </Part>
      <Part title="What we can’t promise" tint>
        <p>No service can promise that it’ll never have a problem, and neither do we.</p>
        <p>{brand.independentReview || 'Independent security professionals haven’t tested this service yet. When they have, we’ll say here who they were and when they did it.'}</p>
        <p>If you’ve found a weakness, <a href="/security">please tell us</a>.</p>
      </Part>
      <Closing title="See what it’s like without giving us anything" text="The questions run in your browser. Your answers aren’t sent to us." />
    </>
  ),
};

/* ---------- Who does the reviews ---------- */

const teamPage: Page = {
  path: '/team',
  title: 'Who does the reviews',
  description: 'Paid application reviews are carried out by named, qualified people. See who they are, what they have to do and how to check their qualifications.',
  body: (
    <>
      <Opening title="Know who’s looking at your application" lead="You’ll know the name of the person reviewing your application, and how to check their qualifications, before you agree to anything." />
      <Part title="Our reviewers">
        {team.length === 0 ? (
          <>
            <p>We haven’t published our reviewers yet. We won’t start any paid review until the person doing it is named here, with qualifications you can check for yourself.</p>
            <p>The free checks, the register and the guided help don’t depend on this.</p>
          </>
        ) : (
          <ul className="people">
            {team.map((m) => (
              <li key={m.name}>
                <h3>{m.name}</h3><p>{m.role}</p><p>{m.background}</p>
                {m.qualifications.length > 0 && <ul className="plain-list">{m.qualifications.map((q) => <li key={q.label}><a href={q.checkUrl} rel="noopener">Check {q.label}</a></li>)}</ul>}
              </li>
            ))}
          </ul>
        )}
      </Part>
      <Part title="How every review is done" tint>
        <List items={[
          'You see the reviewer’s name, the scope and the price, and approve all three, before any work starts.',
          'You confirm that you have the right to let us test the system.',
          'Every finding comes with evidence. If we can’t show it, we don’t report it as a fact.',
          'A second person reads each finding before you see it.',
          'We say what we didn’t look at and what we couldn’t check.',
        ]} />
      </Part>
      <Part title="Ask these of anyone, including us">
        <p>Before you let somebody test your application, ask them:</p>
        <List items={[
          'Who exactly will do the work, and what have they reviewed before?',
          'What will you not look at?',
          'Will you use my live application or a copy of it?',
          'How will you store what you find, and when will you delete it?',
          'What will you show me as evidence?',
          'Will you check again after I’ve fixed things, and does that cost more?',
          'Are you insured for this work?',
        ]} />
      </Part>
      <Closing title="Want to talk it through first?" text="Tell us what your application does and what’s worrying you. A person will reply." action={['/contact', 'Book a consultation']} />
    </>
  ),
};

/* ---------- Reporting a problem ---------- */

const Address = ({ email, fallback }: { email: string; fallback: ReactNode }) => (email ? <a href={`mailto:${email}`}>{email}</a> : fallback);

const security: Page = {
  path: '/security',
  title: 'Report a security problem',
  description: 'Found a security problem in our website or app? Here’s how to tell us, what we’ll do and what we ask of you.',
  body: (
    <>
      <Opening title="Report a security problem" lead="If you’ve found a weakness in our website or app, please tell us first so we can fix it before anyone’s harmed." />
      <Part title="How to tell us">
        <p><Address email={brand.email.security} fallback={<>Our security address will be published here before we launch. Until then, please <a href="/contact?about=question">send us a message</a>.</>} /></p>
        <p>Tell us where the problem is, how to repeat it, and what somebody could do with it. If you’ve come across anybody’s personal information, tell us but don’t send it.</p>
      </Part>
      <Part title="What we’ll do" tint>
        <List items={['Reply within three working days.', 'Tell you whether we can repeat it, and what we plan to do.', 'Let you know when it’s fixed.', 'Thank you by name if you’d like that.']} />
        <p>We don’t pay rewards at the moment.</p>
      </Part>
      <Part title="What we ask of you">
        <List items={[
          'Only test with accounts you made yourself.',
          'Stop as soon as you’ve seen enough to show the problem. Don’t open, change, copy or delete other people’s information.',
          'Don’t slow the service down, send spam, or try to trick our staff, customers or suppliers.',
          'Give us 90 days to fix it before you publish it.',
        ]} />
        <p>If you act in good faith and keep to this, we won’t take legal action against you, or ask anyone else to.</p>
      </Part>
      <Part title="What this covers" tint>
        <p>This website and the {brand.name} app. The companies we rely on, such as our hosting and payment providers, have their own ways to report a problem.</p>
        <p>Reports from automatic tools, with nothing to show that the problem is real, usually aren’t something we can act on.</p>
      </Part>
    </>
  ),
};

/* ---------- Privacy and terms ---------- */

const Draft = () => (brand.legal.approvedOn ? <p className="quiet">Last updated {formatDay(brand.legal.approvedOn)}</p> : (
  <p className="note is-warning">This is a draft. It describes how the service works today, but a solicitor hasn’t approved it yet.</p>
));
const blank = 'to be confirmed before launch';
const Us = ({ start }: { start?: boolean }) => <>{brand.legal.company || `${start ? 'The' : 'the'} company that runs ${brand.name} (${blank})`}{brand.legal.number ? `, company number ${brand.legal.number}` : ''}{brand.legal.address ? `, ${brand.legal.address}` : ''}</>;
const Contact = () => <Address email={brand.email.contact} fallback={<a href="/contact?about=question">the contact form</a>} />;

const COLLECT: { what: string; why: string; basis: string; keep: string }[] = [
  { what: 'Your answers to the free questions, and what you type into the free personal check', why: 'To show you your results', basis: 'We don’t receive them', keep: 'Your answers, and the steps you’ve ticked, stay in your browser until you clear them. What you type about yourself isn’t saved at all' },
  { what: 'The address of a website you check without an account', why: 'To look at it and show you what we found', basis: 'Our legitimate interest in doing what you’ve asked', keep: 'We don’t keep it. The results stay in your browser until you clear them' },
  { what: 'What you send through the contact form', why: 'To reply to you', basis: 'Our legitimate interest in answering you', keep: '12 months' },
  { what: 'Your name, email address, passkeys and the devices you’re signed in on', why: 'To give you an account and keep it safe', basis: 'Our contract with you', keep: 'Until you delete your account. A business keeps your name in its own record of what you did there' },
  { what: 'What you record about your business', why: 'To give you your register, plan and reports', basis: 'Our contract with you', keep: 'Until you delete the business' },
  { what: 'What we find when we look at your websites each day', why: 'To show you what to put right, and tell you when something changes', basis: 'Our contract with you', keep: 'Until you remove the website or delete the business. Anything you’ve put right goes after six months' },
  { what: 'Email addresses you ask us to look up, which hacked companies had them, what kinds of thing their public profiles show, and the steps you’ve ticked', why: 'To show you what’s known about you, and look again each week', basis: 'Our contract with you', keep: 'Until you take the address off or delete your account' },
  { what: 'Requests for help, messages and review findings', why: 'To do the work you’ve asked for', basis: 'Our contract with you', keep: 'Until you delete the business' },
  { what: 'What you’ve bought and when', why: 'To give you what you paid for and keep proper accounts', basis: 'Our contract with you, and tax law', keep: 'Usually six years, in our accounts and with our payment provider' },
  { what: 'What you ask the AI assistant', why: 'To answer you', basis: 'Our contract with you', keep: 'We don’t keep it. Our AI provider normally deletes it within 30 days' },
  { what: 'Scrambled forms of your network address, your email address and the address of a website you check', why: 'To stop people guessing codes, flooding the contact form or using our checker to bother somebody', basis: 'Our legitimate interest in keeping the service safe', keep: 'Up to two days' },
  { what: 'Records of errors, without anything you’ve typed', why: 'To find and fix faults', basis: 'Our legitimate interest in keeping the service working', keep: 'Up to one week' },
];
const SUPPLIERS: { who: string; does: string; sees: string }[] = [
  { who: 'Cloudflare', does: 'Runs the website, app and database', sees: 'Everything you store with us, encrypted while it’s kept' },
  { who: 'Stripe', does: 'Takes card payments', sees: 'Your payment details, which we never see, and what you bought' },
  { who: 'Resend', does: 'Sends our emails', sees: 'Your email address and the email itself' },
  { who: 'Anthropic', does: 'Runs the AI assistant, if you use it', sees: 'What you type to it, and a summary of your register without names' },
  { who: 'Have I Been Pwned', does: 'Tells us which hacked companies had an email address, if you ask us to look it up', sees: 'The address, and nothing else about you. It says that it doesn’t store searches, but its technical records may show them for up to 31 days' },
  { who: 'Gravatar', does: 'Tells us whether that address has a public profile', sees: 'A scrambled form of the address' },
  { who: 'Public records of websites', does: 'Say how a website is set up. We ask Cloudflare’s and Google’s address books, the companies that register domains, Cert Spotter, and Google’s list of known weaknesses', sees: 'The website’s address, or the name and version of the code it uses. They aren’t told who asked' },
];

const privacy: Page = {
  path: '/privacy',
  title: 'Privacy',
  description: 'What information we collect, why, how long we keep it, who else handles it, and how to see it, correct it or have it deleted.',
  body: (
    <>
      <Opening title="Privacy" lead="What we collect, why we need it, how long we keep it and what you can do about it."><Draft /></Opening>
      <Part title="Who we are">
        <p><Us start /> is responsible for the information described here. {brand.legal.icoRegistration ? `We’re registered with the Information Commission (ICO), number ${brand.legal.icoRegistration}.` : `Our registration number with the Information Commission (ICO) is ${blank}.`}</p>
        <p>For anything about privacy, use <Contact />.</p>
      </Part>
      <Part title="What we collect and why" tint>
        <table className="cells">
          <thead><tr><th scope="col">What</th><th scope="col">Why</th><th scope="col">Legal reason</th><th scope="col">How long we keep it</th></tr></thead>
          <tbody>{COLLECT.map((c) => <tr key={c.what}><th scope="row">{c.what}</th><td data-label="Why">{c.why}</td><td data-label="Legal reason">{c.basis}</td><td data-label="How long">{c.keep}</td></tr>)}</tbody>
        </table>
        <p>After something’s deleted, copies in our database backups are gone within 30 days.</p>
        <p>We don’t sell information, use it for advertising or use it to train AI.</p>
      </Part>
      <Part title="Who else handles it">
        <table className="cells">
          <thead><tr><th scope="col">Company</th><th scope="col">What it does for us</th><th scope="col">What it can see</th></tr></thead>
          <tbody>{SUPPLIERS.map((s) => <tr key={s.who}><th scope="row">{s.who}</th><td data-label="Does">{s.does}</td><td data-label="Can see">{s.sees}</td></tr>)}</tbody>
        </table>
        <p>If you look up a company in the personal check, we answer from our own copy of the list, and don’t keep the name.</p>
        <p>Our database is in the European Union. These companies also work in other countries, including the United States, under the safeguards that UK data protection law requires. Have I Been Pwned is run from Australia and keeps its information in the United States. We only send it an address because you’ve asked us to.</p>
      </Part>
      <Part title="People you add to your register" tint>
        <p>You decide what to record about co-founders, developers and other people, and why. We only hold it for you and follow your instructions. Keep it to what you need, and tell them that you keep a record of who has access to what.</p>
      </Part>
      <Part title="Cookies and storage">
        <p>We use one cookie to keep you signed in and another, for a few minutes, while you sign in. The app can’t work without them, so there’s no banner asking you to agree.</p>
        <p>The free checks keep your answers, your website’s results and the steps you’ve ticked in your own browser, so that you can come back to them. You can clear each of them from its own page.</p>
      </Part>
      <Part title="Your rights" tint>
        <p>You can ask to see your information, correct it, delete it, move it elsewhere, limit how it’s used or object to it. You can do most of this yourself in Settings, straight away and for free. For anything else, use <Contact /> and we’ll answer within one month.</p>
      </Part>
      <Part title="If you’re unhappy with how we’ve handled your information">
        <p>Tell us, using <Contact />. Say that it’s a complaint about your information, and what you’d like us to do. We’ll confirm that we’ve got it within 30 days at the latest, look into it, and tell you what we found and what we’ve done about it.</p>
        <p>If you’re still not happy, you can complain to the UK’s regulator, the <a href="https://ico.org.uk/make-a-complaint/" rel="noopener">Information Commission (ICO)</a>.</p>
      </Part>
      <Part title="Changes" tint>
        <p>If we change this in a way that matters to you, we’ll tell you in the app or by email before it takes effect.</p>
      </Part>
    </>
  ),
};

const terms: Page = {
  path: '/terms',
  title: 'Terms',
  description: 'The agreement between you and us when you use the free checks, make an account, pay for a plan or ask for a review.',
  body: (
    <>
      <Opening title="Terms" lead="The agreement between you and us, in plain words."><Draft /></Opening>
      <Part title="Who this is between">
        <p>You, and <Us />. If you’re using {brand.name} for a business, you’re confirming that you’re allowed to agree to this for it.</p>
      </Part>
      <Part title="What you get" tint>
        <p>Tools and guidance to help you record, protect and keep control of your business accounts, see what a stranger can see of your website, and find out what’s known about you. If you pay for it, you also get help from a person.</p>
        <p>What you don’t get is a guarantee. Most of our checks and reports are based on what you tell us. The website check and the personal check look for particular things, from outside, on the day we look. None of them is a full test, a certificate or legal advice, and none of them shows that a system is secure or that nothing about you has got out.</p>
      </Part>
      <Part title="Your part">
        <List items={[
          'Don’t enter passwords, keys or recovery codes. We never need them.',
          'Only record information that you have a right to record.',
          'Keep the email account and devices you sign in with safe, and tell us if somebody else gets in.',
          'Only ask us to look closely at a website if it’s yours, or its owner has asked you to look after it.',
          'Only look yourself up. Don’t add an email address that belongs to somebody else.',
          'Don’t use the service to break the law, attack anyone, or get into systems that aren’t yours.',
        ]} />
      </Part>
      <Part title="Looking at your website" tint>
        <p>By putting our code on a website, you’re telling us that you’re allowed to let us look at it closely, and that you do. If you’ve asked us to keep watching, we look again every day until you turn that off, remove the website here or take the code away.</p>
        <p>We only look, and <a href="/our-checker">this page says exactly how</a>. We can’t tell you about something we didn’t look for or couldn’t reach.</p>
      </Part>
      <Part title="Paying">
        <p>Prices are on the <a href="/pricing">pricing page</a>. {brand.name} plans are a single payment. They don’t renew.</p>
        <p>If you change your mind within 14 days of buying a plan, tell us and we’ll refund you in full. If we’ve already held your guided session, we’ll take off a fair amount for it. This doesn’t affect any other right the law gives you.</p>
      </Part>
      <Part title="Application reviews" tint>
        <p>Before we start, we agree in writing what we’ll look at, who’ll do it and what it costs. You confirm that you own the system or have permission to let us test it.</p>
        <p>A review describes what we found, on the days we looked, within what we agreed. It can’t show that nothing else is wrong. We don’t change your live systems unless you’ve approved the change.</p>
      </Part>
      <Part title="Your information">
        <p>What you put in stays yours. You can download or delete it at any time. Our <a href="/privacy">privacy page</a> explains how we look after it.</p>
      </Part>
      <Part title="If something goes wrong" tint>
        <p>We’ll provide the service with reasonable care and skill. Nothing here takes away rights that the law says can’t be taken away.</p>
        {brand.legal.approvedOn ? null : <p className="note is-warning">For the solicitor: the limit on our responsibility to business customers still needs to be agreed and added here.</p>}
      </Part>
      <Part title="Ending it">
        <p>You can delete your account at any time. We can close an account that’s used to harm others or that breaks these terms. Unless we have to act at once, we’ll tell you first and give you time to download your information.</p>
        <p>If we ever stop running the service, we’ll give you at least 30 days to take a copy of everything.</p>
      </Part>
      <Part title="The law" tint>
        <p>The law of England and Wales applies. If you’re a consumer who lives in Scotland or Northern Ireland, you can also use the courts there.</p>
      </Part>
    </>
  ),
};

export const trust: Page[] = [protect, teamPage, security, privacy, terms];
