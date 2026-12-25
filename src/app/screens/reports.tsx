import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { dayOf, formatMonth } from '../../shared/dates.ts';
import { canUseReport, OFFERS } from '../../shared/plans.ts';
import { buildReport, isReportId, REGISTER_COLUMNS, registerRows, type ReportId, REPORTS, toCsv } from '../../shared/reports.ts';
import { Icon } from '../../ui/icons.tsx';
import { ReportView } from '../../ui/report.tsx';
import { saveFile } from '../../ui/save-file.ts';
import { ActButton, Button } from '../parts/act.tsx';
import { Empty, Go, NotThere, Page, Sect, usePageHead } from '../parts/page.tsx';
import { useInside } from '../session.tsx';

const LIST = { to: '/app/reports', label: 'Reports' };
const IDS = Object.keys(REPORTS) as ReportId[];

const List = ({ ids, open }: { ids: ReportId[]; open: boolean }) => (
  <ul className="lines">{ids.map((id) => <li key={id}><span>{open ? <Link to={`/app/reports/${id}`}>{REPORTS[id].title}</Link> : <strong>{REPORTS[id].title}</strong>}<span className="under">{REPORTS[id].about}</span></span></li>)}</ul>
);

export function Reports() {
  const { ws, today, can } = useInside();
  const mine = IDS.filter((id) => canUseReport(ws.business.plan, id));
  const others = IDS.filter((id) => !mine.includes(id));
  const spreadsheet = () => saveFile(toCsv([REGISTER_COLUMNS, ...registerRows(ws, today)]), `accounts-${today}.csv`, 'text/csv;charset=utf-8');
  return (
    <Page title="Reports" intro={<p>Each report is written from your records when you open it, so it’s never out of date. Read it here, print it, or download it as a PDF to share. None of them contain a password.</p>}>
      <Sect title="Ready to open"><List ids={mine} open /></Sect>
      {others.length > 0 && <Sect title={`With ${OFFERS.essentials.name}`} note={`${OFFERS.essentials.price} once`} action={can.manage && <Go small look="plain" to="/app/settings/billing">See what’s included</Go>}><List ids={others} open={false} /></Sect>}
      <Sect title="As a spreadsheet">
        {ws.assets.length ? <><p>Every account in your register with all its details, to open in Excel, Google Sheets or Numbers.</p><div className="row"><Button small look="plain" onClick={spreadsheet}>Download your accounts</Button></div></> : <p className="quiet">Add some accounts and you can download them here.</p>}
      </Sect>
    </Page>
  );
}

/** Every month since the business was set up, newest first. */
function monthsSince(from: string, today: string): string[] {
  const out: string[] = [];
  for (let [y, m] = today.split('-').map(Number) as [number, number]; `${y}-${String(m).padStart(2, '0')}` >= from.slice(0, 7) && out.length < 36; m > 1 ? (m -= 1) : (m = 12, y -= 1)) out.push(`${y}-${String(m).padStart(2, '0')}`);
  return out;
}

export function OneReport() {
  const { ws, today, can } = useInside();
  const { id = '' } = useParams();
  const months = monthsSince(dayOf(ws.business.createdAt), today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const head = usePageHead(isReportId(id) ? REPORTS[id].title : 'Report');
  if (!isReportId(id)) return <NotThere what="That report" back="/app/reports" />;
  if (!canUseReport(ws.business.plan, id)) {
    return <Page title={REPORTS[id].title} back={LIST}><Empty title={`This comes with ${OFFERS.essentials.name}`} action={can.manage && <Go to="/app/settings/billing?choose=essentials">See what’s included</Go>}>{REPORTS[id].about} It’s {OFFERS.essentials.price} once, with every other report, room for all your accounts and people, and a checklist for anyone who leaves.</Empty></Page>;
  }
  const report = buildReport(id, ws, today, month);
  const pdf = async () => { const { downloadPdf } = await import('../../ui/pdf.ts'); await downloadPdf(report, REPORTS[id].title.toLowerCase().replaceAll(' ', '-')); };
  return (
    <div className="page">
      <div className="stack no-print">
        <Link className="back" to={LIST.to}><Icon name="back" />{LIST.label}</Link>
        {id === 'progress' && months.length > 1 && <div className="field"><label htmlFor="month">Month</label><select id="month" className="select" value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}</select></div>}
        <div className="row"><ActButton work={pdf} done="PDF saved to your downloads">Download PDF</ActButton><Button look="plain" onClick={() => window.print()}>Print</Button></div>
        <p className="quiet">It names your accounts and people, so think about who you give it to.</p>
      </div>
      <ReportView report={report} head={head} />
    </div>
  );
}
