# Security

## Reporting a problem

Please tell us privately, not in a public issue. The website's "Report a security problem" page (`/security`) has the address, what we'll do and what we ask of you.

Never send us a password, a key or anything that belongs to a customer. A description is enough.

## The idea

We do the work of securing a business without asking its founder to give up control of it, even to us. So the strongest protection here is what's missing: there's nowhere in this service to put a password, a key or a recovery code, nothing that can sign in to a customer's accounts, and nothing that can read their email or files.

What it does hold (which accounts a business has, who can reach them, what's weak) would still help somebody who wanted to get in, so it's treated as sensitive.

## The rules, and what enforces them

These come from the product brief. A change that breaks one is wrong, however useful it is.

| Rule | How it's kept | How it's tested |
| --- | --- | --- |
| **The AI model gets no passwords or secret values** | A question that looks as if it holds one is refused, in the browser and again on the server, before anything is sent. The model gets a summary with references such as [A1] in place of names. It has no tools. `src/shared/assistant.ts`, `src/worker/lib/guide.ts` | `test/api/assistant.test.ts` |
| **We never ask for a master password** | No form or database column exists for one, and a password typed into any other box is refused. | `test/api/register.test.ts` |
| **Recovery codes never reach our servers** | The app asks where they're kept, from a list, and nothing else. The one exception is the codes for signing in to this service itself: we make those, show them once and keep only a fingerprint. | `test/api/sign-in.test.ts` |
| **Credentials stay in a vault the customer controls** | The app records a label, where copies have been and which steps are done, never the value. `src/shared/secret-guard.ts` refuses anything that looks like one. | `test/unit/secret-guard.test.ts`, `test/api/register.test.ts` |
| **Logs hold nothing sensitive** | Each log line is a named event with counts, a status or a reference. Nothing a person typed goes in. | `test/api/upkeep.test.ts`, `test/api/assistant.test.ts` |
| **No analytics on sensitive pages** | There are none anywhere. The security headers also stop the browser loading anything from, or sending anything to, another address. `src/shared/headers.ts` | Every browser test fails if a page tries: `test/e2e/helpers.ts` |
| **The least permission needed, for a limited time** | Each role sees only its own work. Support can open a customer's workspace only if the customer allows it, for one, three or seven days, and each look is written in the customer's record first. | `test/api/tenants.test.ts`, `test/api/team.test.ts`, `test/api/staff.test.ts` |
| **Originals are never deleted automatically** | The app isn't connected to anything it could delete from. It tells the founder what to remove, last of all, and they do it. | Nothing to test: no such code |
| **Changes to a live system are approved first** | Work starts only after an owner approves the scope and price they were shown. Each correction needs its own approval. | `test/api/staff.test.ts`, `test/e2e/help.spec.ts` |
| **A failed move can be undone and tried again** | The old credential is cancelled only after the new one is checked. Any step can be marked as not done again. | `test/api/register.test.ts` |
| **Support has no routine access to secrets** | There are none here to reach. | As above |
| **An independent professional review before release** | `npm run deploy` refuses until `independentReview` in `src/shared/brand.ts` says who did it and when. The website says it hasn't happened yet until then. | `scripts/launch-check.mjs` |

The secret guard recognises common kinds of key and password. It will miss some, so it's a safety net and the forms say so.

## Signing in

- There are no passwords. People use a passkey, or an eight-digit code sent by email that works once, for ten minutes, in the browser that asked for it.
- Anyone can switch emailed codes off, so that somebody in their inbox still can't get in. Doing it signs them out everywhere else, in case somebody already was. Staff have to do it.
- A session is a random token in a cookie that scripts can't read. The database keeps only a fingerprint of it. It ends after 7 days unused, or 30 days whatever happens, and can be ended from any other device.
- Anything that could hand over an account or lose data asks the person to confirm it's them, if they haven't in the last 15 minutes.
- The app answers only over an encrypted connection. A visit without one is moved to `https` first. For the public pages, that's a switch in Cloudflare called Always Use HTTPS, and README.md asks for it before going live.
- Attempts are limited for each email address and each network, and more tightly for the two together. One stranger asking for codes over and over runs out long before the real owner is kept out.
- A change to how somebody signs in is written in the record of every business they can reach.

## Teams

Every business always has an owner. Only an owner can invite an administrator, and has to confirm it's them first. When somebody is removed, or given a smaller role, any invitations they could no longer send stop working. Rules like these are checked at the moment of saving, so two people acting at once can't get round them.

Before a change that's hard to undo, an owner or administrator can ask another one to approve it. Only the person who was asked can answer, after confirming it's them. The app has no way to edit the question or the answer afterwards. It's a record of who agreed, not a lock, because nothing here can stop somebody making the change on the provider's own site. `test/api/approvals.test.ts`

## Keeping customers apart

Everything about a business sits behind one check in `src/worker/lib/http.ts` that the caller belongs to it. A business you don't belong to answers exactly like one that doesn't exist. `test/api/tenants.test.ts` tries every route as a stranger and as a visitor who isn't signed in, and fails if a new route is missing from its list.

## Staff

Staff sign in with a passkey only. Each has one role: administrator, reviewer or support. Reviewers and administrators can open every request with its findings. Support staff see only how far each finding has got, unless the customer lets them in. A finding reaches a customer only after a second member of staff has checked the exact version they read. The first administrator comes from the `STAFF_EMAILS` secret. After that, administrators add and remove people in the console.

## The private test copy

A second copy, for trying changes, has its own database and a front door: every page, file and API call on it needs a code first. It stays shut if no code has been set, and wrong codes are limited. The live copy has no such door, because it's meant to be found. `src/worker/lib/door.ts`, `test/api/door.test.ts`

## The record

Every change is written down with who made it. The database itself refuses to edit or delete those entries, and they go only when the whole business is deleted. After that we keep one line for each thing the business bought, without its name, for our tax records.

## What this doesn't cover

- Nobody independent has tested it yet.
- Whoever controls the Cloudflare account, this repository or the email provider can get round all of this. Protect those three first, with passkeys and more than one trusted person.
- Someone who can read a customer's inbox can sign in as them until they switch to passkeys only.
- A change can be approved by one other person. Rules that need several people to agree aren't built yet.
