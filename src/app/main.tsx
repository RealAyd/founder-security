import '../styles/app.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { type ComponentType, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, useRouteError } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { hooks } from './api.ts';
import { CantLoad, Loading, NotThere } from './parts/page.tsx';
import { queries, signInPath } from './session.tsx';
import { Inside, Root } from './shell.tsx';
import { Outside } from './screens/outside.tsx';

/** Each screen is fetched the first time somebody opens it. */
const from = <M extends object>(load: () => Promise<M>) => (name: keyof M) => ({ lazy: async () => ({ Component: (await load())[name] as ComponentType }) });
const entry = from(() => import('./screens/sign-in.tsx'));
const start = from(() => import('./screens/start.tsx'));
const overview = from(() => import('./screens/overview.tsx'));
const approvals = from(() => import('./screens/approvals.tsx'));
const accounts = from(() => import('./screens/accounts.tsx'));
const adding = from(() => import('./screens/account-add.tsx'));
const account = from(() => import('./screens/account.tsx'));
const websites = from(() => import('./screens/websites.tsx'));
const personal = from(() => import('./screens/personal.tsx'));
const plan = from(() => import('./screens/plan.tsx'));
const protection = from(() => import('./screens/protection.tsx'));
const credentials = from(() => import('./screens/credentials.tsx'));
const people = from(() => import('./screens/people.tsx'));
const leaving = from(() => import('./screens/offboarding.tsx'));
const recovery = from(() => import('./screens/recovery.tsx'));
const help = from(() => import('./screens/help.tsx'));
const findings = from(() => import('./screens/findings.tsx'));
const reports = from(() => import('./screens/reports.tsx'));
const assistant = from(() => import('./screens/assistant.tsx'));
const notifications = from(() => import('./screens/notifications.tsx'));
const settings = from(() => import('./screens/settings.tsx'));
const billing = from(() => import('./screens/billing.tsx'));
const privacy = from(() => import('./screens/privacy.tsx'));
const you = from(() => import('./screens/you.tsx'));
const desk = from(() => import('./staff/frame.tsx'));
const work = from(() => import('./staff/work.tsx'));
const reviewing = from(() => import('./staff/findings.tsx'));
const customers = from(() => import('./staff/customers.tsx'));
const front = from(() => import('./staff/desk.tsx'));
const admin = from(() => import('./staff/admin.tsx'));

function Broken() {
  const error = useRouteError();
  console.error(error);
  return <CantLoad error={new Error('Something went wrong on this page. Your information is safe. Try loading it again.')} />;
}

const router = createBrowserRouter([
  {
    path: '/app', Component: Root, ErrorBoundary: Broken, HydrateFallback: () => <Loading what="Opening your account" />,
    children: [
      { Component: Outside, children: [{ path: 'sign-in', ...entry('SignIn') }, { path: 'invite', ...entry('Invitation') }, { path: 'start', ...start('Start') }] },
      {
        path: 'staff', ...desk('StaffConsole'), ErrorBoundary: Broken,
        children: [
          { index: true, element: <Navigate to="/app/staff/requests" replace /> },
          { path: 'requests', ...work('Work') },
          { path: 'requests/:id', ...work('OneJob') },
          { path: 'requests/:id/findings/new', ...reviewing('WriteFinding') },
          { path: 'requests/:id/findings/:finding', ...reviewing('StaffFindingPage') },
          { path: 'requests/:id/findings/:finding/edit', ...reviewing('WriteFinding') },
          { path: 'customers', ...customers('Customers') },
          { path: 'customers/:id', ...customers('OneCustomer') },
          { path: 'customers/:id/records', ...customers('Records') },
          { path: 'enquiries', ...front('Enquiries') },
          { path: 'orders', ...front('StaffOrders') },
          { path: 'incidents', ...admin('Incidents') },
          { path: 'incidents/new', ...admin('EditIncident') },
          { path: 'incidents/:id', ...admin('EditIncident') },
          { path: 'record', ...admin('StaffRecord') },
          { path: 'team', ...admin('StaffTeam') },
          { path: 'sign-in', ...desk('YourSignIn') },
          { path: '*', Component: NotThere },
        ],
      },
      {
        Component: Inside, ErrorBoundary: Broken,
        children: [
          { index: true, ...overview('Overview') },
          { path: 'plan', ...plan('Plan') },
          { path: 'plan/finished', ...plan('Finished') },
          { path: 'plan/answers', ...plan('Answers') },
          { path: 'approvals', ...approvals('Approvals') },
          { path: 'approvals/new', ...approvals('AskForApproval') },
          { path: 'websites', ...websites('Websites') },
          { path: 'websites/:id', ...websites('OneWebsite') },
          { path: 'personal', ...personal('PersonalCheck') },
          { path: 'accounts', ...accounts('Accounts') },
          { path: 'accounts/projects', ...accounts('Projects') },
          { path: 'accounts/add', ...adding('AddAccounts') },
          { path: 'accounts/check', ...adding('CheckAccounts') },
          { path: 'accounts/import', ...adding('ImportAccounts') },
          { path: 'accounts/new', ...account('EditAccount') },
          { path: 'accounts/:id', ...account('Account') },
          { path: 'accounts/:id/edit', ...account('EditAccount') },
          { path: 'protection', ...protection('Protection') },
          { path: 'protection/:id', ...protection('ProtectOne') },
          { path: 'credentials', ...credentials('Credentials') },
          { path: 'credentials/new', ...credentials('EditCredential') },
          { path: 'credentials/vault', ...credentials('VaultChoice') },
          { path: 'credentials/:id', ...credentials('OneCredential') },
          { path: 'credentials/:id/edit', ...credentials('EditCredential') },
          { path: 'people', ...people('People') },
          { path: 'people/reviews', ...people('Reviews') },
          { path: 'people/:id', ...people('OnePerson') },
          { path: 'people/:id/offboarding', ...leaving('Leaving') },
          { path: 'recovery', ...recovery('Recovery') },
          { path: 'help', ...help('Help') },
          { path: 'help/new', ...help('NewRequest') },
          { path: 'help/findings', ...findings('Findings') },
          { path: 'help/findings/:id', ...findings('OneFinding') },
          { path: 'help/:id', ...help('OneRequest') },
          { path: 'reports', ...reports('Reports') },
          { path: 'reports/:id', ...reports('OneReport') },
          { path: 'assistant', ...assistant('Assistant') },
          { path: 'notifications', ...notifications('Notifications') },
          { path: 'settings', ...settings('BusinessSettings') },
          { path: 'settings/team', ...settings('Team') },
          { path: 'settings/billing', ...billing('Billing') },
          { path: 'settings/privacy', ...privacy('Privacy') },
          { path: 'settings/record', ...privacy('ActivityRecord') },
          { path: 'settings/sign-in', ...you('You') },
          { path: '*', Component: NotThere },
        ],
      },
    ],
  },
]);

/** A session can end while a page is open. Go back to where they were once they have signed in again. */
hooks.signedOut = () => {
  if (!queries.getQueryData(['me'])) return;
  queries.clear();
  void router.navigate(signInPath(router.state.location));
};

// After an update, a page that was already open can ask for a file that has been replaced. Loading the page again fixes it.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('reloaded') ?? 0);
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem('reloaded', String(Date.now()));
  event.preventDefault();
  location.reload();
});

createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queries}><RouterProvider router={router} /></QueryClientProvider></StrictMode>);
