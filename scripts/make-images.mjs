import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

/**
 * Makes the picture people see when a link to the site is shared, the app icons and the logo in emails,
 * from the site as it looks now. Run it again if you change the name or the logo:
 *
 *     npm run dev          (in one window)
 *     npm run make-images  (in another)
 */
const SITE = process.env.SITE ?? 'http://localhost:5173';
mkdirSync('public', { recursive: true });
const browser = await chromium.launch();

const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
await card.goto(SITE, { waitUntil: 'networkidle' });
await card.evaluate(() => {
  const pick = (slot, value) => { const s = document.querySelector(`[data-slot=${slot}] select`); s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); };
  pick('domain', 'yes'); pick('hosting', 'no'); pick('code', 'yes'); pick('database', 'unsure'); pick('payments', 'yes'); pick('email', 'no');
  const [brand, title, board] = ['.brand', '.home-top h1', '#rack'].map((q) => document.querySelector(q));
  board.querySelector('.board-foot').remove();
  const words = document.createElement('div');
  words.append(brand, title);
  const page = document.createElement('div');
  page.className = 'social';
  page.append(words, board);
  document.body.replaceChildren(page);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    body { background: var(--mist); }
    .social { display: grid; grid-template-columns: 1fr 35.8rem; gap: 2.4rem; align-items: center; width: 1200px; height: 630px; padding: 0 2.6rem 0 3.4rem; }
    .social > div { display: grid; gap: 1.8rem; } .social .brand { font-size: 1.6rem; } .social h1 { margin: 0; font: 600 2.85rem/1.14 var(--serif); letter-spacing: -0.012em; }
    .social h1 span { display: block; }`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
});
await card.evaluate(() => document.fonts.ready);
await card.screenshot({ path: 'public/social.png' });

const logo = readFileSync('public/favicon.svg', 'utf8');
for (const [file, size, edge] of [['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['apple-touch-icon.png', 180, 0]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // Phones round the corners themselves, so these are square.
  await page.setContent(`<body style="margin:0;background:#0f2c4a">${logo.replace('rx="6"', `rx="${edge}"`).replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body>`);
  await page.screenshot({ path: `public/${file}` });
}

// Emails carry the logo inside them, at three times the size it's shown.
const small = await browser.newPage({ viewport: { width: 108, height: 108 } });
await small.setContent(`<body style="margin:0;background:transparent">${logo.replace('<svg ', '<svg width="108" height="108" style="display:block" ')}</body>`);
const png = (await small.screenshot({ omitBackground: true })).toString('base64');
writeFileSync('src/worker/lib/mail-logo.ts', `/** The logo in emails, as a PNG. Made by \`npm run make-images\` from public/favicon.svg. */\nexport const LOGO = '${png}';\n`);
await browser.close();
console.log('Wrote public/social.png and the icons.');
