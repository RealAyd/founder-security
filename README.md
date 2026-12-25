# Founder Security

Security for founders who build with AI: a website, a free security check, and an app where a founder records what their business runs on, who can get into it and what to put right first.

It never asks for, sees or stores a password, key or recovery code. [SECURITY.md](SECURITY.md) shows how that's kept, rule by rule.

"Founder Security" is a working name. Change it once, in [`src/shared/brand.ts`](src/shared/brand.ts), and it changes everywhere.

## What's built

- **Website:** home, services for founders and agencies, moving credentials, pricing, sample report, how we protect you, the team, guides, contact, reporting a problem, privacy and terms.
- **Five free checks**, with no sign-up. The answers stay in the visitor's browser.
- **The app:** register of accounts and projects, action plan, account protection, credential list, people and access reviews, a checklist for when somebody leaves, asking a co-founder to approve a big change, recovery planning, professional help and findings, six reports as PDFs, an assistant, billing, and a copy or deletion of everything.
- **The staff console:** requests and quotes, findings that a second person checks, customers, enquiries, orders, incidents, staff and the record of who did what.

Left for later on purpose: GitHub and provider connections, the agency dashboard, continuous monitoring, changes that need several people to approve them, and moving credentials automatically. The site says "coming" where it mentions them.

## See it on your own computer

You need [Node.js](https://nodejs.org) 22.19 or later, or 24.11 or later.

```sh
npm ci
cp .dev.vars.example .dev.vars
```

Open `.dev.vars` and put a long random value after `SESSION_SECRET=`. This makes one:

```sh
node -e "console.log(require('crypto').randomBytes(36).toString('base64'))"
```

Then start it, and open <http://localhost:5173>:

```sh
npm run dev
```

Your computer doesn't send emails, so sign-in codes appear in the terminal instead. To see the staff console, add `STAFF_EMAILS=you@example.com` to `.dev.vars`, sign in with that address and open `/app/staff`.

## Before you launch

`npm run launch-check` lists what's still missing. Nothing goes live until this list is empty, because nobody but you can supply these:

| What | Where it goes | Why |
| --- | --- | --- |
| Web address | `address` in `settings.ts` | Passkeys belong to one address. If you change it later, everyone has to add theirs again. |
| Database id | `databaseId` in `settings.ts` | Step 2 below makes the database. |
| Address emails come from | `emailFrom` in `settings.ts` | Sign-in codes are sent by email, so nobody gets in without it. |
| Founder's name | `founderName` in `src/shared/brand.ts` | The home page says who's behind this. |
| Company name, number and registered address | `legal` in `src/shared/brand.ts` | UK companies have to show these on their website. |
| ICO registration number | `icoRegistration` in `src/shared/brand.ts` | You're looking after personal information. [Register with the ICO](https://ico.org.uk/for-organisations/data-protection-fee/). |
| Contact address and security address | `email` in `src/shared/brand.ts` | People need to reach you, and to report a problem privately. |
| Date a solicitor approved the privacy notice and terms | `approvedOn` in `src/shared/brand.ts` | They're drafts. Both pages say so until you add the date. |
| Who tested the service, and when | `independentReview` in `src/shared/brand.ts` | Your own rule: an independent professional security review before release. |

Two more change what you can sell:

- **Your reviewers.** Add real people to `team` in `src/shared/brand.ts`, with links to their qualifications. Until then the team page says nobody is listed, and application reviews can't be quoted.
- **Prices.** They're all in `src/shared/plans.ts`. Decide whether they include VAT before you take a payment.

## Putting it live for the first time

You need a [Cloudflare](https://dash.cloudflare.com) account that has your domain in it. The Workers Paid plan is worth having: it raises the daily limits, and lets you take the database back to any minute of the last 30 days instead of 7.

1. **Sign in.**

   ```sh
   npx cf auth login
   ```

2. **Make the database**, in the European Union. Copy the `uuid` it shows into `databaseId` under `live` in `settings.ts`. The region can't be changed later.

   ```sh
   npx cf d1 create --name founder-security --jurisdiction eu
   ```

3. **Fill in the rest** of `settings.ts` and `src/shared/brand.ts`.

4. **Make the first secret.** Create a file called `.env.first-deploy`, which Git ignores, with one line. Use the command above to make the value, and keep a copy in your password manager.

   ```
   SESSION_SECRET=your long random value
   ```

5. **Go live**, then delete that file.

   ```sh
   npm run deploy -- --secrets-file .env.first-deploy
   ```

6. **Add the other secrets**, one at a time. Each command asks for the value and hides it as you type.

   ```sh
   npx cf workers secrets update RESEND_API_KEY --worker founder-security --type secret_text
   npx cf workers secrets update STAFF_EMAILS --worker founder-security --type secret_text
   ```

7. **Become the first administrator.** Sign in with the address you put in `STAFF_EMAILS`. In Your sign-in, add a passkey and switch off emailed codes. Then open `/app/staff`.

### The secrets

| Name | What it does | Without it |
| --- | --- | --- |
| `SESSION_SECRET` | Protects sign-ins, codes and invitations. **If you change it, everybody is signed out and the recovery codes they saved for their account here stop working.** | Nothing runs |
| `RESEND_API_KEY` | Sends email through [Resend](https://resend.com). Prove you own your domain there first, and make a key that can only send. | Nobody can sign in |
| `STAFF_EMAILS` | The first of these addresses to sign in becomes the administrator, but only while there isn't one. Separate them with commas. Everybody else is added in the console. | No staff console |
| `STRIPE_SECRET_KEY` | Takes card payments. Make a restricted key that can only write Checkout Sessions. | "Buy" becomes "Request an invoice" |
| `STRIPE_WEBHOOK_SECRET` | Proves a payment message came from [Stripe](https://dashboard.stripe.com/webhooks). Send `checkout.session.completed` and `checkout.session.async_payment_succeeded` to `https://yourdomain.com/api/stripe/webhook`. | Card payments stay off |
| `ANTHROPIC_API_KEY` | Lets the assistant answer typed questions. Also choose a [Claude model](https://platform.claude.com/docs/en/models/overview) for `assistantModel` in `settings.ts`, and set a spending limit. | It keeps to its eight built-in answers |

Refunds are made in Stripe, then recorded in the staff console.

## Changing it afterwards

```sh
npm run deploy
```

It checks the settings, runs every test, builds, brings the database up to date and only then goes live. If anything fails, it stops and the live site stays as it was.

**Try it privately first.** Make a second database called `founder-security-staging`, fill in `staging` in `settings.ts`, and follow the same steps with `npm run deploy -- staging` and `--worker founder-security-staging`. Search engines are asked to leave that copy alone, but anyone with the address can open it, so don't put real customers in it.

**Undo a change.** In the Cloudflare dashboard, open Workers & Pages, then founder-security, then Deployments. Choose Rollback on the version you want back. This doesn't undo changes to the database.

**Take the database back to an earlier moment.** Everything saved since then is lost, so do this only when that's better than leaving it:

```sh
npx cf d1 time-travel restore YOUR_DATABASE_ID --timestamp 2027-01-05T09:30:00Z
```

## When something goes wrong

If a customer sees "Something went wrong on our side", they're given a reference. Find it in the Cloudflare dashboard under the Worker's logs, or watch as it happens:

```sh
npx cf observability tail --worker founder-security
```

If you think somebody has got in, or information has leaked, record it under Incidents in the staff console. You may have 72 hours to tell the ICO, starting when you find out.

## Checking a change

| Command | What it does |
| --- | --- |
| `npm run check` | Types, lint rules, unit tests and server tests |
| `npm run test:e2e` | Uses the finished build in a real browser: every page and every signed-in screen on a computer and two phone sizes, and the journeys that matter |
| `npm run check-links` | Opens every outside link. Providers move their help pages, so run it monthly. |

The first time you run the browser tests, install the browser with `npx playwright install chromium`, or set `CHROMIUM_PATH` to one you already have. GitHub runs the first two for every change.

One thing to switch on yourself: in the repository's Settings on GitHub, open Advanced Security and enable Dependabot alerts. GitHub then warns you when a package this depends on turns out to have a weakness.

## Finding your way around

| Folder | What's in it |
| --- | --- |
| `src/shared` | The rules and the words: what counts as a problem, the questions, services, guides, plans and reports. Used by the browser and the server. |
| `src/site` | The public website, turned into plain pages when it's built |
| `src/check` | The free checks |
| `src/app` | The customer app, and the staff console in `src/app/staff` |
| `src/worker` | The server: who may do what, and everything that's saved |
| `migrations` | Every change to the database, in order. After editing `src/worker/db/schema.ts`, run `npm run db:generate`. |
| `test` | Unit, server and browser tests |

It runs as one [Cloudflare Worker](https://developers.cloudflare.com/workers/) with a D1 database. If an AI tool is helping you change it, [CLAUDE.md](CLAUDE.md) holds the rules it has to follow.
