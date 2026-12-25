# Rules for working on this code

Founder Security helps founders who built their business with AI keep control of it: a public website, free checks, a checker that looks at their websites from outside every day, a personal check, a customer app and a staff console. One Cloudflare Worker, a D1 database, React and TypeScript. README.md explains running and releasing it, and SECURITY.md explains how it protects people.

The founder isn't a developer. Explain what you changed and why in plain words, and say what you didn't test.

## Never

- Ask for, accept, store, log, email or send to an AI model a password, a key, a recovery code or a master password. Record a label and where it's kept.
- Connect to, change or delete anything in a customer's own accounts.
- Look closely at a website until whoever's asking has shown it's theirs. Even then, only look: no signing in, guessing passwords, sending forms or trying to break anything, and never keep a key, what's in a private file or a customer's record.
- Look up anybody but the person who's asking, or an email address they haven't shown is theirs. No search by name or by face, no photo, no box for a date of birth or a card, and no trying an address on other companies' websites.
- Give the assistant tools, names, notes or links from the register, or let it act on text a customer pastes.
- Add analytics, trackers, fonts or scripts from another company, or file uploads.
- Show staff a customer's workspace without the customer's permission, or a finding before a second person has checked it.
- Claim that anything is secure, safe or compliant, or show answers to questions as if they'd been verified.
- Invent people, qualifications, testimonials, numbers, prices or company details. Leave the gap: `npm run launch-check` reports it.
- Deploy, or change the live database, without being asked.

If a request needs one of these, say so before writing any code.

## Checking your work

```sh
npm run check       # types, lint rules, unit and server tests
npm run test:e2e    # the finished build in a real browser
```

Run both before you say something works. Look at changed screens yourself, on a computer and a phone.

## How things are done here

- **Rules live in `src/shared`.** The browser and the server use the same ones. A task on the action plan is worked out from facts in `tasks.ts`, so change the fact, not the task.
- **Reading a request:** always use `body()` from `src/worker/lib/http.ts`. It checks the shape and refuses anything that looks like a secret. Never call `c.req.json()`.
- **Saving something:** use `commit()` or `run()` from `src/worker/lib/write.ts`, with an `audit()` entry in the same call. The personal check is the one exception: its changes aren't written down, because the people somebody works with can read that record.
- **A new route:** anything about one business goes under `/api/b/:bid`, where membership is checked first. Find records with both the id and the business. Add the route to `test/api/tenants.test.ts`, which fails if you don't.
- **Something serious:** call `requireRecent()`, so the person confirms it's them.
- **A rule that has to hold**, such as a limit, the step something is at, or there always being an owner: check it as it's saved, with `onlyIf` on the `audit()` entry. Two people can press a button at once.
- **Anything a stranger can call, or that sends an email or costs money:** call `limit()`. For strangers, do it before `body()`, so requests we turn down count too.
- **Asking for anything outside:** use `Outside` from `src/worker/watch/outside.ts`, never `fetch`. It keeps us off private networks, and to 44 requests a run.
- **Something new to look for on a website:** the words go in `src/shared/watch/rules.ts`, and finding it goes in one of the steps in `src/worker/watch`. Say when we've really looked, with `looked()`. That's what lets the daily watch call a problem gone.
- **Emails** never name an account, a weakness, a finding or what somebody can reach. They say something is waiting.
- **Changing the database:** edit `src/worker/db/schema.ts`, run `npm run db:generate`, and commit the new file in `migrations`. Never edit one that's already been used.
- **Plans and prices** are only in `src/shared/plans.ts`. What differs between copies of the service is only in `settings.ts`.

## Words

British English, short sentences, contractions. Say "two-step sign-in", not MFA. Explain a technical word the first time. A button says what it does, and the message afterwards uses the same word. Status is always an icon and words, never colour alone. Don't use capitals for labels, arrows on links or dots between facts.

How serious something is gets one set of words: Urgent, High, Medium, Low, from `src/shared/levels.ts`. A problem on a website, a task, a leak and a finding all use them, and an area or an account shows the worst thing in it. Don't give anything words of its own for this. One button has one name wherever it appears: the button that leads to the questions is `PRIMARY` in `src/site/layout.tsx`.

## Things that will catch you out

- Cloudflare's command is `cf`. Don't add Wrangler or a Wrangler configuration file.
- `cloudflare.config.ts` can't import from `src`, apart from the Worker itself: the development server then refuses to serve that file.
- D1 allows 100 values in one query and 50 bytes in a `like` pattern. Raw statements can't go in a Drizzle batch, so use `db.$client` for those.
- The security headers block inline scripts and styles, and setting HTML from text. Zod runs with `jitless` for the same reason.
- Headings we write use Besley. It has no ẹ or ọ, so anything a customer typed is always set in Public Sans, on screen and in PDFs.
- Tests look at a made-up internet, `test/internet.ts`. To try the checker on something real, use a website of our own or one made for testing, such as example.com or badssl.com. Never anybody else's.
- Tracing is off on purpose in `cloudflare.config.ts`. A trace would keep the email address of everybody who's looked up.
- Cloudflare's free plan gives an account five timers, and each copy of this uses two. It also stops requests that keep going over a hundredth of a second of work. Reading a website's public records takes about that long by itself, and the deeper looks take more, so real use needs the paid plan. Any look can be cut off: on the pages, `tryDoors()` carries on with the others, and the daily watch saves "didn't finish" first and replaces it at the end.
- Development, unit tests and browser tests print emails instead of sending them. No other mode does.
- On the private test copy (`APP_ENV` is `staging`) every request goes through the Worker, so nobody can walk round its front door in `src/worker/lib/door.ts`. On the live copy, Cloudflare hands out the pages without running our code. Never write the test copy's address or its code in a file Git keeps: this repository is public.
- A Claude Code session in the cloud can put up the test copy, but not the live one, which has to go up from the founder's own computer. Cloudflare's store for pages wants a one-time pass for each file, and the session's connection replaces it with its own sign-in. That's why the test copy's pages travel inside its Worker (`scripts/pack-pages.ts`). If the founder has connected Cloudflare to the session, set `CLOUDFLARE_API_TOKEN` to any words, make `.env.staging` as README.md describes, and run `npm run deploy -- staging`.
