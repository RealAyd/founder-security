/** Just enough reading of a web page to answer our questions, without building the whole page in memory. */
export type Tag = { name: string; at: Record<string, string> };
export type Page = { title: string; tags: Tag[]; meta: (name: string) => string; urls: (name: string, attribute: string) => string[] };

const TAGS = /<(script|a|link|img|meta|iframe|form|input|html|body)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTRIBUTES = /([\w:@.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': '\'', apos: '\'', nbsp: ' ', '#x27': '\'', '#x2F': '/', '#47': '/' };
const plain = (text: string) => text.replace(/&(amp|lt|gt|quot|apos|nbsp|#39|#x27|#x2F|#47);/g, (_, name: string) => ENTITIES[name]!);
/** A page with more than this many tags isn't going to tell us anything new in the rest. */
const MOST = 1500;

export function readPage(html: string): Page {
  const tags: Tag[] = [];
  for (const m of html.matchAll(TAGS)) {
    const at: Record<string, string> = {};
    for (const a of m[2]!.matchAll(ATTRIBUTES)) at[a[1]!.toLowerCase()] ??= plain(a[2] ?? a[3] ?? a[4] ?? '');
    tags.push({ name: m[1]!.toLowerCase(), at });
    if (tags.length >= MOST) break;
  }
  return {
    title: plain(/<title[^>]*>([^<]{0,300})/i.exec(html)?.[1] ?? '').trim(), tags,
    meta: (name) => tags.find((t) => t.name === 'meta' && (t.at.name ?? t.at.property ?? '').toLowerCase() === name)?.at.content ?? '',
    urls: (name, attribute) => tags.filter((t) => t.name === name && t.at[attribute]).map((t) => t.at[attribute]!),
  };
}

/** Full addresses, without the part after a #, and without repeats. */
export function resolved(urls: string[], base: string): URL[] {
  const seen = new Map<string, URL>();
  for (const u of urls) {
    let url: URL;
    try { url = new URL(u, base); } catch { continue; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    url.hash = '';
    if (!seen.has(url.href)) seen.set(url.href, url);
  }
  return [...seen.values()];
}
