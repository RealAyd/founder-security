/** Opens every outside link in the catalogue and guides. Help pages move, so run this every month or so. */
const { SERVICES } = await import('../src/shared/catalogue/services.ts');
const { VAULTS, SECRET_MANAGERS } = await import('../src/shared/catalogue/vaults.ts');
const { GUIDES } = await import('../src/shared/guides.ts');

const links = new Map();
const add = (where, url) => url && links.set(url, [...(links.get(url) ?? []), where]);
for (const s of SERVICES) for (const k of ['secure', 'recovery', 'people', 'transfer']) add(`${s.name} (${k})`, s[k]?.url);
for (const v of VAULTS) for (const k of ['start', 'import', 'share', 'emergency']) add(`${v.name} (${k})`, v[k]?.url);
for (const m of SECRET_MANAGERS) add(m.label, m.url);
for (const g of GUIDES) for (const m of JSON.stringify(g).matchAll(/https?:\/\/[^\s"')\\]+/g)) add(`Guide: ${g.title}`, m[0]);

const agent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36';
const queue = [...links];
const broken = [];
const blocked = [];
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [url, where] = next;
    try {
      const res = await fetch(url, { headers: { 'user-agent': agent, 'accept-language': 'en-GB,en' }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404 || res.status === 410) broken.push([res.status, url, where]);
      else if (!res.ok) blocked.push([res.status, url, where]);
    } catch (error) {
      blocked.push([error.name, url, where]);
    }
  }
}));

for (const [status, url, where] of blocked) console.log(`Check by hand (${status}): ${url}  [${where.join(', ')}]`);
for (const [status, url, where] of broken) console.log(`BROKEN (${status}): ${url}  [${where.join(', ')}]`);
console.log(`${links.size} links checked, ${broken.length} broken, ${blocked.length} to check by hand.`);
process.exit(broken.length ? 1 : 0);
