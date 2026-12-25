import type { ReactNode, RefObject } from 'react';
import { formatDay } from '../shared/dates.ts';
import type { Block, Report } from '../shared/reports.ts';
import { StatusLabel } from './icons.tsx';
import { toneOf } from './tones.ts';

/** Status words get their shape and colour wherever they appear in a table. */
export const Cell = ({ text }: { text: string }) => { const tone = toneOf(text); return tone ? <StatusLabel tone={tone}>{text}</StatusLabel> : <>{text}</>; };

export function ReportBlock({ block }: { block: Block }): ReactNode {
  switch (block.type) {
    case 'text': return <p>{block.text}</p>;
    case 'note': return <p className="note">{block.text}</p>;
    case 'heading': return <h3>{block.text}</h3>;
    case 'list': { const items = block.items.map((x) => <li key={x}>{x}</li>); return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>; }
    case 'checklist':
      return (
        <ul className="checklist">
          {block.items.map((x) => <li key={x.text} className={x.done ? 'is-done' : undefined}><span className="box" aria-hidden="true" />{x.text}<span className="sr">{x.done ? ' (done)' : ' (to do)'}</span></li>)}
        </ul>
      );
    case 'table':
      if (!block.rows.length) return <p className="quiet">{block.empty}</p>;
      return (
        <table className="cells">
          <thead><tr>{block.columns.map((c) => <th key={c.label} scope="col">{c.label}</th>)}</tr></thead>
          <tbody>
            {block.rows.map((row, r) => (
              // Rows have no id of their own, and never change while they are on screen.
              // oxlint-disable-next-line react/no-array-index-key
              <tr key={r}>{row.map((text, i) => (i ? <td key={block.columns[i]!.label} data-label={block.columns[i]!.label}><Cell text={text} /></td> : <th key="first" scope="row">{text}</th>))}</tr>
            ))}
          </tbody>
        </table>
      );
    case 'action':
      return (
        <article className="action">
          <h3>{block.title}</h3>
          <p>{block.why}</p>
          {block.steps.length > 0 && <ol>{block.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
          {block.meta && <p className="quiet">{block.meta}</p>}
        </article>
      );
  }
}

/** The same report a PDF is made from. */
export function ReportView({ report, headingLevel = 'h1', head }: { report: Report; headingLevel?: 'h1' | 'h2'; head?: RefObject<HTMLHeadingElement | null> }) {
  const Title = headingLevel;
  return (
    <div className="report">
      <header>
        <Title ref={head} tabIndex={head && -1}>{report.title}</Title>
        <p className="quiet">{report.subject.replace(/\.$/, '')}. Written on {formatDay(report.date)}</p>
        <p className="lead">{report.summary}</p>
      </header>
      {report.sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.intro && <p>{s.intro}</p>}
          {/* oxlint-disable-next-line react/no-array-index-key -- blocks are fixed text in a fixed order */}
          {s.blocks.map((b, i) => <ReportBlock key={i} block={b} />)}
        </section>
      ))}
      <p className="note">{report.footer}</p>
    </div>
  );
}
