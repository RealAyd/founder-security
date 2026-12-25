/**
 * Just enough reading of a web page to answer our questions, without building the whole page in memory. It follows a
 * browser's own rules for where a tag starts and ends. So a tag that a stranger has typed into some text, or that's
 * inside the page's code, is never taken for part of the page. It goes through the page once, whatever's in it.
 */
export type Tag = { name: string; at: Record<string, string> };
export type Page = {
  title: string; tags: Tag[];
  /** Only the ones in the head of the page, which nobody but its owner writes. */
  head: Tag[];
  meta: (name: string) => string; urls: (name: string, attribute: string) => string[];
};

/** The tags we have questions about, and what we ask about them. */
const KEPT = new Set(['script', 'a', 'link', 'img', 'meta', 'iframe', 'form', 'input', 'html', 'body']);
const ASKED = new Set(['href', 'src', 'action', 'content', 'name', 'property', 'rel', 'type']);
/** What a browser allows in a head. Anything else ends it, when the page doesn't say itself where it ends. */
const IN_HEAD = new Set(['html', 'head', 'meta', 'link', 'base', 'title', 'style', 'script', 'noscript', 'template']);
/** Whatever's inside one of these is only text, up to its own ending. */
const ENDINGS = new Map(['script', 'style', 'title', 'textarea', 'xmp', 'iframe', 'noembed', 'noframes'].map((name) => [name, new RegExp(`</${name}[\\t\\n\\f\\r />]`, 'gi')]));

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': '\'', apos: '\'', nbsp: ' ', '#x27': '\'', '#x2F': '/', '#47': '/' };
const plain = (text: string) => text.replace(/&(amp|lt|gt|quot|apos|nbsp|#39|#x27|#x2F|#47);/g, (_, name: string) => ENTITIES[name]!);
/** A page with more than this many tags isn't going to tell us anything new in the rest. */
const MOST = 1500;

const NAME = /<(\/?)([a-z][^\t\n\f\r />]*)/iy;
const COMMENT_END = /--!?>/g;
const WORDS = /[^\t\n\f\r ]/;
const after = (pattern: RegExp, text: string, from: number) => { pattern.lastIndex = from; return pattern.exec(text); };
const isSpace = (c: number) => c === 32 || (c >= 9 && c <= 13 && c !== 11);

export function readPage(html: string): Page {
  const tags: Tag[] = [];
  const head: Tag[] = [];
  let title: string | null = null;
  let inHead = true;
  /** How much of the head came before the first thing that a browser wouldn't have in one. */
  let sure: number | null = null;
  /** Inside something the browser keeps out of the page. */
  let aside = 0;

  for (let i = 0; tags.length < MOST;) {
    const start = html.indexOf('<', i);
    if (start < 0) break;
    if (inHead && sure === null && WORDS.test(html.slice(i, start))) sure = head.length;

    const named = after(NAME, html, start);
    if (!named) {
      i = skip(html, start);
      if (i === start + 1) sure ??= head.length;
      continue;
    }
    const ends = named[1] === '/';
    const name = named[2]!.toLowerCase();
    const tag: Tag | null = !ends && KEPT.has(name) ? { name, at: Object.create(null) as Tag['at'] } : null;
    const end = endOf(html, NAME.lastIndex, tag?.at);
    // It's never finished, so a browser shows nothing of it, or of anything after it.
    if (!end) break;
    i = end.at;

    if (inHead) {
      if (ends ? name === 'html' || name === 'body' || name === 'br' : !IN_HEAD.has(name)) sure ??= head.length;
      if (name === (ends ? 'head' : 'body')) { inHead = false; sure = head.length; }
      else if (name === 'noscript' || name === 'template') aside = Math.max(0, aside + (ends ? -1 : 1));
      else if (tag && !aside) head.push(tag);
    }
    if (tag) tags.push(tag);

    // A drawing inside the page can have a <title/> of its own, and that one's finished. In the head, a browser doesn't see it that way.
    const ending = ends || (end.closed && sure !== null) ? undefined : ENDINGS.get(name);
    if (!ending) continue;
    const stop = after(ending, html, i)?.index;
    if (name === 'title') title ??= html.slice(i, Math.min(stop ?? html.length, i + 300));
    if (stop === undefined) break;
    i = stop;
  }
  return {
    title: plain(title ?? '').trim(), tags, head: head.slice(0, sure ?? head.length),
    meta: (name) => tags.find((t) => t.name === 'meta' && (t.at.name ?? t.at.property ?? '').toLowerCase() === name)?.at.content ?? '',
    urls: (name, attribute) => tags.filter((t) => t.name === name && t.at[attribute]).map((t) => t.at[attribute]!),
  };
}

/** Where to carry on after something that starts like a tag and isn't one: a comment, <!doctype html>, or a less-than sign. */
function skip(html: string, start: number): number {
  const next = html[start + 1];
  if (next !== '!' && next !== '?' && next !== '/') return start + 1;
  if (!html.startsWith('<!--', start)) return html.indexOf('>', start) + 1 || html.length;
  const short = /^-?>/.exec(html.slice(start + 4, start + 6));
  if (short) return start + 4 + short[0].length;
  return after(COMMENT_END, html, start + 4) ? COMMENT_END.lastIndex : html.length;
}

/** Where a tag ends, starting straight after its name, and whether it closes itself. A quote only counts after an equals sign, as in a browser. */
function endOf(html: string, from: number, at?: Tag['at']): { at: number; closed: boolean } | null {
  let closed = false;
  for (let i = from; i < html.length;) {
    let c = html.charCodeAt(i);
    if (c === 62 /* > */) return { at: i + 1, closed };
    closed = c === 47 /* / */;
    if (isSpace(c) || closed) { i += 1; continue; }
    const start = i;
    do { i += 1; c = html.charCodeAt(i); } while (i < html.length && !isSpace(c) && c !== 47 && c !== 62 && c !== 61);
    const name = at ? html.slice(start, i).toLowerCase() : '';
    while (isSpace(html.charCodeAt(i))) i += 1;
    let value = '';
    if (html.charCodeAt(i) === 61 /* = */) {
      do i += 1; while (isSpace(html.charCodeAt(i)));
      const quote = html[i];
      let end = i;
      if (quote === '"' || quote === '\'') {
        i += 1;
        end = html.indexOf(quote, i);
        if (end < 0) return null;
      } else while (end < html.length && !isSpace(c = html.charCodeAt(end)) && c !== 62) end += 1;
      if (at && ASKED.has(name)) value = plain(html.slice(i, end));
      i = quote === '"' || quote === '\'' ? end + 1 : end;
    }
    if (at && ASKED.has(name)) at[name] ??= value;
  }
  return null;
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
