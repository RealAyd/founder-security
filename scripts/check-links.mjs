import { readdirSync, readFileSync } from 'node:fs';

/** Opens every outside link that a person can follow. Providers move their help pages, so run this every month or so. */
const PLACES = ['README.md', 'SECURITY.md', ...readdirSync('src').filter((d) => d !== 'worker').map((d) => `src/${d}`)];
/** Half an address that our code finishes, with an ending to try it with. */
const ENDINGS = { 'https://haveibeenpwned.com/Breach/': 'Adobe' };
/** Made-up addresses, and the name of a file format that only looks like one. */
const NOT_LINKS = /^https?:\/\/(localhost|yourdomain\.com|[\w-]+\.YOUR-NAME\.workers\.dev|www\.sitemaps\.org|([\w-]+\.)*example(\.com|\.test)?([/:]|$))/;

const links = new Map();
const files = PLACES.flatMap((p) => (p.endsWith('.md') ? p : readdirSync(p, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${p}/${f}`)));
for (const file of files) {
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    for (const [url] of line.matchAll(/https?:\/\/[^\s"'`<>()\\\]${}]+\.[^\s"'`<>()\\\]${}]+/g)) if (!NOT_LINKS.test(url)) links.set(url, [...(links.get(url) ?? []), `${file}:${i + 1}`]);
  });
}

const agent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36';
const queue = [...links];
const broken = [];
const byHand = [];
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [url, where] = next;
    try {
      const res = await fetch(url + (ENDINGS[url] ?? ''), { headers: { 'user-agent': agent, 'accept-language': 'en-GB,en' }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404 || res.status === 410) broken.push([res.status, url, where]);
      else if (!res.ok) byHand.push([res.status, url, where]);
    } catch (error) {
      byHand.push([error.name, url, where]);
    }
  }
}));

// Some sites turn away anything that isn't a person, so those are for you to open.
for (const [status, url, where] of byHand) console.log(`Open it yourself (${status}): ${url}\n  ${where.join('\n  ')}`);
for (const [status, url, where] of broken) console.log(`BROKEN (${status}): ${url}\n  ${where.join('\n  ')}`);
console.log(`${links.size} links checked. ${broken.length} broken, ${byHand.length} to open yourself.`);
process.exit(broken.length ? 1 : 0);
