import { type Color, PDFDocument, type PDFFont, type PDFPage, rgb } from '@cantoo/pdf-lib';
import fontkit from '@cantoo/fontkit';
import { brand } from '../shared/brand.ts';
import { formatDay } from '../shared/dates.ts';
import type { Block, Report } from '../shared/reports.ts';
import { MARK } from './mark.ts';
import { type Tone, toneOf } from './tones.ts';
import { saveFile } from './save-file.ts';

/**
 * Turns a report into an A4 PDF, in the browser. Nothing is uploaded to make it.
 * The same report object is shown on screen, so the two can never disagree.
 */
const A4 = { width: 595.28, height: 841.89 };
const SIDE = 54;
const TOP = 60;
const BOTTOM = 66;
const WIDTH = A4.width - SIDE * 2;

const hex = (h: string): Color => rgb(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]));
const INK = hex('#12263a');
const SOFT = hex('#44596d');
const LINE = hex('#c3d0db');
const MIST = hex('#f0f4f7');
const RAIL = hex('#5d83a8');
const TONE: Record<Tone, Color> = { good: hex('#1a6841'), improve: hex('#8f4d00'), attention: hex('#ab2219'), unverified: hex('#4d6073'), not_asked: hex('#4d6073') };
const SHAPE: Record<Tone, string> = {
  good: 'M4 0a4 4 0 1 0 0 8a4 4 0 1 0 0-8z', improve: 'M4 0L8.4 7.6H-.4z', attention: 'M2.4 0h3.2L8 2.4v3.2L5.6 8H2.4L0 5.6V2.4z',
  unverified: 'M4 0a4 4 0 1 0 0 8a4 4 0 1 0 0-8z', not_asked: 'M0 3.2h8v1.6H0z',
};

export type Fonts = { regular: ArrayBuffer | Uint8Array; bold: ArrayBuffer | Uint8Array };
type Style = { bold?: boolean; size?: number; colour?: Color; leading?: number };

export async function makePdf(report: Report, fonts: Fonts): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });
  const letters = new Set(regular.getCharacterSet());
  doc.setTitle(`${report.title}: ${report.subject}`, { showInWindowTitleBar: true });
  doc.setAuthor(brand.name);
  doc.setCreator(brand.name);
  doc.setLanguage('en-GB');

  /** A letter the font lacks loses its accent before it's replaced, so a name stays readable. */
  const clean = (text: string) => Array.from(text.normalize('NFC').replace(/[\t\r\n]+/g, ' '), (ch) => {
    if (letters.has(ch.codePointAt(0)!)) return ch;
    const plain = ch.normalize('NFD')[0]!;
    return letters.has(plain.codePointAt(0)!) ? plain : '?';
  }).join('');

  const widths = new Map<string, number>();
  const measure = (word: string, font: PDFFont, size: number) => {
    const key = `${font === bold ? 'b' : 'r'}${word}`;
    let w = widths.get(key);
    if (w === undefined) widths.set(key, (w = font.widthOfTextAtSize(word, 100) / 100));
    return w * size;
  };
  const wrap = (text: string, font: PDFFont, size: number, width: number): string[] => {
    const space = measure(' ', font, size);
    const lines: string[] = [];
    let line = '';
    let used = 0;
    for (let word of clean(text).split(' ').filter(Boolean)) {
      // A web address or a long name with no spaces is broken rather than run off the page.
      while (measure(word, font, size) > width) {
        let cut = word.length - 1;
        while (cut > 1 && measure(word.slice(0, cut), font, size) > width) cut -= 1;
        if (line) lines.push(line);
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
        line = '';
        used = 0;
      }
      const w = measure(word, font, size);
      if (line && used + space + w > width) { lines.push(line); line = word; used = w; } else { used += (line ? space : 0) + w; line = line ? `${line} ${word}` : word; }
    }
    if (line) lines.push(line);
    return lines;
  };

  let page!: PDFPage;
  let y = 0;
  const newPage = () => { page = doc.addPage([A4.width, A4.height]); y = A4.height - TOP; };
  /** Starts a new page unless there is room for this much. */
  const need = (height: number) => { if (y - height < BOTTOM) newPage(); };
  const face = (s: Style) => ({ font: s.bold ? bold : regular, size: s.size ?? 10.5, colour: s.colour ?? INK, leading: (s.size ?? 10.5) * (s.leading ?? 1.45) });

  const write = (text: string, s: Style = {}, x = SIDE, width = WIDTH) => {
    const f = face(s);
    for (const line of wrap(text, f.font, f.size, width)) {
      need(f.leading);
      page.drawText(line, { x, y: y - f.size, size: f.size, font: f.font, color: f.colour });
      y -= f.leading;
    }
  };
  const heightOf = (text: string, s: Style = {}, width = WIDTH) => { const f = face(s); return wrap(text, f.font, f.size, width).length * f.leading; };
  const rule = (colour = LINE, thickness = 0.75) => page.drawLine({ start: { x: SIDE, y }, end: { x: SIDE + WIDTH, y }, thickness, color: colour });

  const items = (list: string[], mark: (i: number) => string | 'todo' | 'done') => {
    list.forEach((text, i) => {
      const label = mark(i);
      need(Math.min(heightOf(text, {}, WIDTH - 20), 32));
      const top = y;
      const box = label === 'todo' || label === 'done';
      if (box) page.drawRectangle({ x: SIDE + 1, y: top - 10.5, width: 9, height: 9, borderColor: label === 'done' ? TONE.good : SOFT, borderWidth: 1, ...(label === 'done' ? { color: TONE.good } : {}) });
      else page.drawText(label, { x: SIDE + 1, y: top - 10.5, size: 10.5, font: regular, color: SOFT });
      write(text, {}, SIDE + 20, WIDTH - 20);
      y -= 2.5;
    });
  };

  const tableBlock = (b: Extract<Block, { type: 'table' }>) => {
    if (!b.rows.length) return write(b.empty, { colour: SOFT });
    const total = b.columns.reduce((n, c) => n + c.width, 0);
    const cols = b.columns.map((c) => (c.width / total) * WIDTH);
    const size = b.columns.length > 5 ? 8.5 : 9.5;
    const leading = size * 1.4;
    const row = (cells: string[], header: boolean) => {
      const lines = cells.map((text, i) => {
        const tone = header ? undefined : toneOf(text);
        const s = header || tone || i === 0 ? bold : regular;
        return { tone, font: s, text: wrap(text, s, size, cols[i]! - 10 - (tone ? 12 : 0)) };
      });
      const height = Math.max(1, ...lines.map((l) => l.text.length)) * leading + 9;
      return { height, draw: () => {
        let x = SIDE;
        lines.forEach((l, i) => {
          if (l.tone) page.drawSvgPath(SHAPE[l.tone], { x, y: y - 6, color: TONE[l.tone], borderWidth: 0 });
          l.text.forEach((t, n) => page.drawText(t, { x: x + (l.tone ? 12 : 0), y: y - 5 - size - n * leading, size, font: l.font, color: header ? SOFT : l.tone ? TONE[l.tone] : INK }));
          x += cols[i]!;
        });
        y -= height;
        rule(header ? INK : LINE, header ? 1.2 : 0.6);
      } };
    };
    const header = row(b.columns.map((c) => c.label), true);
    const rows = b.rows.map((r) => row(r, false));
    need(header.height + (rows[0]?.height ?? 0));
    header.draw();
    for (const r of rows) {
      if (y - r.height < BOTTOM) { newPage(); header.draw(); }
      r.draw();
    }
  };

  const block = (b: Block) => {
    switch (b.type) {
      case 'text': write(b.text); break;
      case 'note': {
        const height = heightOf(b.text, { size: 10 }, WIDTH - 26) + 16;
        need(height);
        page.drawRectangle({ x: SIDE, y: y - height, width: WIDTH, height, color: MIST });
        page.drawRectangle({ x: SIDE, y: y - height, width: 3, height, color: RAIL });
        y -= 8;
        write(b.text, { size: 10 }, SIDE + 15, WIDTH - 26);
        y -= 8;
        break;
      }
      case 'heading': need(50); y -= 4; write(b.text, { bold: true, size: 11.5 }); break;
      case 'list': items(b.items, (i) => (b.ordered ? `${i + 1}.` : '•')); break;
      case 'checklist': items(b.items.map((x) => x.text), (i) => (b.items[i]!.done ? 'done' : 'todo')); break;
      case 'table': tableBlock(b); break;
      case 'action': {
        // The heading never sits alone at the foot of a page.
        need(Math.min(200, heightOf(b.title, { bold: true, size: 11.5 }) + heightOf(b.why) + 40));
        rule();
        y -= 10;
        write(b.title, { bold: true, size: 11.5 });
        y -= 1;
        write(b.why);
        y -= 4;
        if (b.steps.length) items(b.steps, (i) => `${i + 1}.`);
        if (b.meta) { y -= 1; write(b.meta, { size: 9.5, colour: SOFT }); }
        y -= 2;
        break;
      }
    }
    y -= 9;
  };

  newPage();
  // The helmet is 40 wide and 56 tall on its square of 64, so this moves it over to start at the margin.
  for (const [shape, colour] of [[MARK.lit, '#6f879d'], [MARK.shaded, '#3d5a76'], [MARK.keyhole, '#ffffff']] as const) page.drawSvgPath(shape, { x: SIDE - 12 * 0.36, y: y + 15.2, scale: 0.36, color: hex(colour), borderWidth: 0 });
  page.drawText(clean(brand.name), { x: SIDE + 21, y, size: 12, font: bold, color: INK });
  y -= 26;
  write(report.title, { bold: true, size: 23, leading: 1.2 });
  y -= 4;
  write(`${report.subject.replace(/\.$/, '')}. Written on ${formatDay(report.date)}`, { colour: SOFT });
  y -= 8;
  write(report.summary, { size: 12 });
  y -= 14;
  for (const s of report.sections) {
    need(90);
    write(s.title, { bold: true, size: 15, leading: 1.3 });
    y -= 6;
    if (s.intro) { write(s.intro); y -= 8; }
    s.blocks.forEach(block);
    y -= 12;
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const small = { size: 8.5, font: regular, color: SOFT };
    p.drawLine({ start: { x: SIDE, y: 50 }, end: { x: SIDE + WIDTH, y: 50 }, thickness: 0.6, color: LINE });
    const count = `Page ${i + 1} of ${pages.length}`;
    const room = WIDTH - measure(count, regular, 8.5) - 24;
    wrap(report.footer, regular, 8.5, room).slice(0, 2).forEach((line, n) => p.drawText(line, { x: SIDE, y: 36 - n * 11, ...small }));
    p.drawText(count, { x: SIDE + WIDTH - measure(count, regular, 8.5), y: 36, ...small });
  });
  return doc.save();
}

let loaded: Promise<Fonts> | undefined;
const font = async (weight: number) => { const r = await fetch(`/fonts/public-sans-${weight}.ttf`); if (!r.ok) throw new Error('Font not available'); return r.arrayBuffer(); };

export async function downloadPdf(report: Report, name: string): Promise<void> {
  loaded ??= Promise.all([font(400), font(700)]).then(([regular, bold]) => ({ regular, bold }));
  let fonts: Fonts;
  try { fonts = await loaded; } catch (error) { loaded = undefined; throw error; }
  saveFile(await makePdf(report, fonts), `${name}-${report.date}.pdf`, 'application/pdf');
}
