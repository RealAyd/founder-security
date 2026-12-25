import { readFileSync } from 'node:fs';
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/shared/assessment/checks.ts';
import { buildReport, checkReport, REPORTS, type Report, type ReportId } from '../../src/shared/reports.ts';
import { makePdf } from '../../src/ui/pdf.ts';
import { emptyWorkspace, sampleWorkspace, today } from './helpers.ts';

const fonts = { regular: new Uint8Array(readFileSync('public/fonts/public-sans-400.ttf')), bold: new Uint8Array(readFileSync('public/fonts/public-sans-700.ttf')) };
const pagesOf = async (report: Report) => {
  const bytes = await makePdf(report, fonts);
  expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  return (await PDFDocument.load(bytes)).getPageCount();
};

describe('PDF reports', () => {
  it.each(Object.keys(REPORTS) as ReportId[])('%s can be made with nothing recorded and with a full register', async (id) => {
    expect(await pagesOf(buildReport(id, emptyWorkspace(), today))).toBeGreaterThan(0);
    const full = await pagesOf(buildReport(id, sampleWorkspace(), today));
    expect(full).toBeGreaterThan(0);
    expect(full).toBeLessThan(15);
  });

  it('can be made from every free check', async () => {
    for (const check of CHECKS) expect(await pagesOf(checkReport(check, { 'domain-control': 'no', 'mfa-email': 'unsure' }, sampleWorkspace().business.context, today))).toBeGreaterThan(0);
  });

  it('copes with names from any alphabet, very long words and empty text', async () => {
    const report: Report = {
      id: 'ownership', title: 'Ọlá Adébáyọ̀ — 株式会社 — Ελλάδα 🙂', subject: 'x'.repeat(400), date: today, summary: '', footer: 'Ṣẹ́gun '.repeat(80),
      sections: [{ title: 'Ẹnu', intro: '', blocks: [
        { type: 'table', columns: [{ label: 'A', width: 50 }, { label: 'B', width: 50 }], rows: [['https://example.com/' + 'a'.repeat(300), ''], ...Array.from({ length: 120 }, (_, i) => [`Row ${i}`, 'Requires attention'])], empty: '' },
        { type: 'action', title: 'مرحبا', why: 'Здравствуйте', steps: Array.from({ length: 60 }, (_, i) => `Step ${i} ${'word '.repeat(40)}`), meta: '' },
        { type: 'note', text: 'n '.repeat(300) },
        { type: 'checklist', items: [{ text: '', done: false }, { text: 'Done', done: true }] },
      ] }],
    };
    expect(await pagesOf(report)).toBeGreaterThan(3);
  });
});
