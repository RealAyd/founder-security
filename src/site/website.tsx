import { AddressForm, StartScreen } from '../website/start.tsx';
import { Closing, Opening, type Page, Part } from './layout.tsx';

/* ---------- The website check ---------- */

const websiteCheck: Page = {
  path: '/website-check',
  title: 'Website check: could somebody break into my website?',
  description: 'Type your website’s address and see what a stranger can see: open files, exposed keys, unfinished work and broken pages. Free, with no sign-up.',
  entry: 'website',
  body: (
    <>
      <noscript><div className="wrap"><p className="note">The website check needs JavaScript. Our <a href="/guides">guides</a> work without it.</p></div></noscript>
      <div id="website"><StartScreen /></div>
    </>
  ),
};

/** On the home page. A small script takes the address across, after the # so that it isn't written down anywhere on the way. */
export const WebsiteBox = () => (
  <section className="site-ask">
    <div className="wrap">
      <div><h2>Could somebody break into your website?</h2><p>Put in its address and we’ll look at it from the outside, the way a stranger would. Open doors, things left undone, things that are broken.</p></div>
      <div><AddressForm id="home-address" /><noscript><p>This needs JavaScript. Our <a href="/guides">guides</a> work without it.</p></noscript></div>
    </div>
  </section>
);

/* ---------- For anybody who finds us in their records ---------- */

const checker: Page = {
  path: '/our-checker',
  title: 'About our website checker',
  description: 'What FounderSecurityCheck is, what it does when it visits a website, what it never does, and how to turn it away.',
  body: (
    <>
      <Opening title="Has our checker visited your website?" lead="If you’ve seen the name FounderSecurityCheck in your records, somebody asked us to look at your website." />
      <Part title="What it does for anybody">
        <p>It opens your home page and your robots.txt file, the way a visitor and a search engine would. It also reads the public records for your domain.</p>
        <p>If somebody tells us that the website is theirs, it looks for the code we gave them. That could be in your domain’s records, inside the head of your home page, or in a small file called founder-security.txt.</p>
        <p>That’s all we do for somebody who hasn’t shown that the website is theirs.</p>
      </Part>
      <Part title="What it does for the owner" tint>
        <p>Once the owner has put our code on the website, or on its domain, it goes further. It asks for files that are often left open by mistake, reads the code your website sends to visitors, asks your database what it shows to strangers, and looks for other addresses under your domain. We check that the code is still there each time.</p>
        <p>Where the code is decides how much we look at. On an address like shop.example.com, it covers that address and nothing else. On example.com, or in its domain records, it covers every address under it.</p>
        <p>It never asks for more than 44 things in one go.</p>
      </Part>
      <Part title="What it never does">
        <ul className="plain-list">
          <li>Sign in, or guess a password.</li>
          <li>Send a form, or change anything.</li>
          <li>Send anything meant to break or confuse a website, or to slow it down.</li>
          <li>Keep what’s in a file, or read a customer’s record.</li>
        </ul>
      </Part>
      <Part title="How to turn it away" tint>
        <p>Add these two lines to your robots.txt file. We read it each time, so it works straight away.</p>
        <pre className="lines">User-agent: FounderSecurityCheck{'\n'}Disallow: /</pre>
        <p>After that we open nothing else there, whoever asks, even if our code is on it. We can still read your domain’s public records, because those aren’t on your website.</p>
        <p>The file only speaks for the address it’s on. When the owner of a whole domain asks us to look, we can still open the front page of its other addresses, and read code that the main website keeps there.</p>
        <p>You can also take our code off your website. Without it, we can only see what any visitor sees.</p>
        <p>If you think somebody’s using our checker to bother you, <a href="/contact?about=question">tell us</a>.</p>
      </Part>
      <Closing title="Want to know what it saw?" text="Look at your own website the same way. It’s free, and you don’t need an account." action={['/website-check', 'Check my website']} />
    </>
  ),
};

export const websitePages: Page[] = [websiteCheck, checker];
