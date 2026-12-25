import { findingTurn } from '../../shared/model.ts';
import { useInside } from '../session.tsx';
import { Tabs } from './page.tsx';

export function HelpTabs() {
  const { ws } = useInside();
  return <Tabs label="Professional help" items={[['/app/help', 'Requests'], ['/app/help/findings', 'Findings', ws.findings.filter((f) => findingTurn(f.status) === 'you').length]]} />;
}

/** What each person sees depends on what they may do. Everyone has their own sign-in settings. */
export function SettingsTabs() {
  const { can } = useInside();
  const items: [string, string][] = [];
  if (can.manage) items.push(['/app/settings', 'Business']);
  if (can.read) items.push(['/app/settings/team', 'Team']);
  if (can.manage) items.push(['/app/settings/billing', 'Billing'], ['/app/settings/privacy', 'Privacy and data']);
  return items.length ? <Tabs label="Settings" items={[...items, ['/app/settings/sign-in', 'You and signing in']]} /> : null;
}
