import { describe, expect, it } from 'vitest';
import { readPage } from '../../src/worker/watch/page.ts';
import { robots } from '../../src/worker/watch/site.ts';

const LINE = '<meta name="founder-security" content="mine">';
/** Whether the owner's line counts, wherever it's been put. */
const counts = (html: string) => readPage(html).head.some((t) => t.name === 'meta' && t.at.name === 'founder-security' && t.at.content === 'mine');
const took = (work: () => unknown) => { const began = Date.now(); work(); return Date.now() - began; };

describe('reading a page', () => {
  it('sees what a browser sees', () => {
    const page = readPage(`<!DOCTYPE html><HTML lang=en><head><title>Cakes &amp; bakes</title><META NAME=description CONTENT='5 > 3 &amp; more' content="second one">
      <link rel="stylesheet" href="/a.css?x=1&amp;y=2"/><!-- <a href="/hidden"> --><script src=/app.js async></script><script>document.write('<a href="/written">')</script></head>
      <body><a class="x" href="/one">1</a><a href=/two>2</a><a "odd" href="/three">3</a>5 < 6<a/href="/four">4</a><textarea><a href="/typed"></textarea><img alt="<a href='/alt'>" src="/pic.png"><title>Not this one</title></body>`);
    expect(page.title).toBe('Cakes & bakes');
    expect(page.meta('description')).toBe('5 > 3 & more');
    expect(page.urls('a', 'href')).toEqual(['/one', '/two', '/three', '/four']);
    expect(page.urls('script', 'src')).toEqual(['/app.js']);
    expect(page.urls('link', 'href')).toEqual(['/a.css?x=1&y=2']);
    expect(page.urls('img', 'src')).toEqual(['/pic.png']);
  });
  it('takes the owner’s line from the head, however the page is written', () => {
    for (const html of [
      `<!doctype html><html><head>${LINE}<title>Hi</title></head><body></body></html>`,
      `<title>Hi</title><style>p{}</style>${LINE}<body>`,
      `<head><script>if (a < b) document.write("</p>")</script>${LINE}</head>`,
      `<head><noscript><img src="/count.png"></noscript>${LINE}</head>`,
      // Something that doesn't belong in a head ends it for a browser, but this page says for itself where its head stops.
      `<head><div></div>${LINE}</head>`,
      `<HEAD><META CONTENT=mine NAME=founder-security /></HEAD>`,
      `<head><!-- the shop's own --><style>${'a{}'.repeat(40_000)}</style>${LINE}</head>`,
    ]) expect(counts(html), html.slice(0, 90)).toBe(true);
  });
  it('doesn’t take it from anywhere a visitor could have written', () => {
    for (const html of [
      `<head><title>${LINE}</title></head>`, `<head><title>Search for ${LINE}</title></head>`,
      `<head><script>window.reviews = ["${LINE}"]</script></head>`, `<head><script type="application/ld+json">{"review":"${LINE.replaceAll('"', '\\"')}"}</script></head>`,
      `<head><!-- ${LINE} --></head>`, `<head><meta name="description" content='${LINE}'></head>`, `<head><noscript>${LINE}</noscript></head>`, `<head><template>${LINE}</template></head>`, `<head><style>${LINE}</style></head>`,
      `<head></head>${LINE}<body>`, `<head></head><body><p>${LINE}</p></body>`, `<title>Hi</title><p>Reviews</p>${LINE}`, `<title>Hi</title>Reviews ${LINE}`, `<p>${LINE}</p></head>`.replace('</head>', ''),
      // Never finished, so nothing after it is part of the page.
      `<head><title>Hi ${LINE}`, `<head><script>var a = 1; ${LINE}</head>`, `<head><meta name="description" content="Hi ${LINE.replaceAll('"', '\'')}</head>`, `<head><!-- ${LINE}</head>`,
    ]) expect(counts(html), html).toBe(false);
  });
  it('isn’t slowed down by a page made to slow it down', () => {
    const size = 250_000;
    for (const piece of ['<', '<a ', '<a "', '<a \'', '<title ', '<title>', '<meta =', '<!--', '<!', '</', '</a ', '<a href="', '<script>', '<script ', '<a b=', '<svg/', '&amp', ' ', '\n', '<x>', '<a x="">']) {
      const html = piece.repeat(Math.ceil(size / piece.length)).slice(0, size);
      expect(took(() => readPage(html)), JSON.stringify(piece)).toBeLessThan(400);
    }
  });
});

describe('what a robots.txt file asks for', () => {
  it('knows whether it means us, everybody or somebody else', () => {
    expect(robots('User-agent: *\nDisallow: /admin')).toEqual({ us: false, everyone: false });
    expect(robots('User-agent: *\nDisallow: /')).toEqual({ us: false, everyone: true });
    expect(robots('# No thanks\r\nuser-agent:FounderSecurityCheck # you\r\nDISALLOW:/\r\n')).toEqual({ us: true, everyone: false });
    expect(robots('User-agent: GPTBot\nUser-agent: FounderSecurityCheck\nCrawl-delay: 5\nDisallow: /\n\nUser-agent: *\nAllow: /')).toEqual({ us: true, everyone: false });
    expect(robots('User-agent: FounderSecurityCheck\nDisallow: /\nAllow: /')).toEqual({ us: false, everyone: false });
    expect(robots('User-agent: GPTBot\nDisallow: /')).toEqual({ us: false, everyone: false });
    expect(robots('')).toEqual({ us: false, everyone: false });
  });
  it('isn’t slowed down by a long one', () => {
    const names = Array.from({ length: 900 }, (_, i) => `User-agent: bot-${i}`).join('\n');
    expect(took(() => { for (let i = 0; i < 20; i += 1) robots(`${names}\n${'Disallow: /\n'.repeat(700)}`); })).toBeLessThan(400);
  });
});
