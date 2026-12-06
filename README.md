# ebank-qa

Playwright + TypeScript tests for [e-Bank](https://github.com/selenide/ebank), a small SvelteKit demo bank built for practising test automation. The app itself is not in this repo. It gets cloned next to it and the tests run against its production build.

128 tests. 119 pass, and 9 are marked `test.fail()` because they pin down real defects I found in the app. If someone fixes one of those bugs, its test starts "unexpectedly passing" and the run goes red, which is the point: someone then removes the marker and the check becomes a regular regression test.

## Running it

You need Node 20+ and both repos side by side:

```
C:\dev\ebank-app   <- git clone https://github.com/selenide/ebank ebank-app
C:\dev\ebank-qa    <- this repo
```

```bash
cd ebank-app && npm install && cd ..
cd ebank-qa && npm install && npx playwright install chromium

npm test              # builds the app, starts vite preview on :4173, runs everything
npm run test:smoke    # just the @smoke tests
npm run report        # open the last HTML report
```

Environment variables, all optional:

| Variable | Default | Use |
| --- | --- | --- |
| `EBANK_APP_DIR` | `../ebank-app` | where the app checkout lives |
| `EBANK_PORT` | `4173` | port for `vite preview` |
| `EBANK_BASE_URL` | (unset) | test an already-running instance and skip starting the server |

## How the app works (and why that matters for testing)

There's no backend. Login is checked against a hardcoded list in the JS bundle, the session lives in `sessionStorage`, and transactions, cards and messages live in `localStorage` under `ebank.<user>.<kind>`. Full notes are in [docs/EXPLORATION.md](docs/EXPLORATION.md).

So when a test checks "the backend", it reads localStorage. That's the system of record here. The integrity tests check three places agree after every payment: what the UI shows, what's in storage, and what ends up in the exported files.

"Network failure" means something specific too. The only things the app fetches after page load are lazy JS chunks (jsPDF, SheetJS, route code). Those are what I break with `page.route()`, which is also what real users hit on a bad connection or right after a redeploy.

## Layout

```
src/
  pages/            page objects, one per screen, plus Header
  fixtures/test.ts  page-object fixtures, loginAs(), payAndSign()
  data/             demo users, payment builder, hostile input strings
  utils/
    storage.ts      read/seed localStorage and sessionStorage
    exportParsers.ts  PDF text extraction (unpdf) and xlsx parsing (SheetJS)
    money.ts        parse "€1,234.50" back into a number
tests/
  auth/             login, route guards, logout, session handling
  statement/        page sizes, ordering, empty state, per-user data
  payments/         form validation, SMS signing, double submits, integrity
  exports/          PDF and Excel downloads, parsed and compared to storage
  resilience/       chunk load failures, offline, storage quota errors
docs/EXPLORATION.md notes from exploring the app before writing tests
```

The app has `data-testid` on everything, so the page objects use `getByTestId` throughout. A few two-tab tests drive the second tab with raw test IDs, since building a full set of page objects for a throwaway tab felt like overkill.

## What's covered

| Area | Tests | Highlights |
| --- | --- | --- |
| Login | 19 | all 3 users, wrong/unknown/swapped passwords, same error for unknown user and bad password, SQL-injection and script strings, 10k-char input, case and whitespace rules, double-click |
| Session and routes | 18 | every protected route redirects, Back after logout, per-tab sessions, corrupt session JSON, forged and stale sessions |
| Statement | 12 | 5/10/25/50 page sizes including "more than we have", first and last rows stable across size changes, one row, zero rows, re-seeding after corrupt storage, user isolation |
| Payment form | 31 | 0, 0.00, -0.01, 0.01, exactly 100,000, 100,000.01, 1e6, 21-digit numbers, rounding, bad IBANs, max lengths, XSS payloads rendered as text |
| SMS signing | 15 | code goes to the right phone, wrong codes counted, lockout cancels the payment, malformed codes, resend invalidates the old code, refresh keeps state |
| Integrity and concurrency | 12 | UI vs storage vs balance after a payment, cent rounding over several payments, double-click and 5 submits in one tick, Back/Forward and reload can't replay, two tabs |
| Exports | 9 | real PDF/xlsx by magic bytes, filenames, every row parsed and compared to storage, exports ignore the on-screen page size, new payment appears in next export, formula-looking payees, empty export |
| Resilience | 6 | chunk aborted, chunk returns 500, recovery after reload, offline navigation, localStorage quota errors |
| Messages and cards | 5 | read state, badge count, per-user state, card numbers masked |

## Bugs found

Each of these has a `@known-defect` test with the reason in its annotation. `npx playwright test --grep @known-defect` runs just those.

1. **Wrong SMS codes count twice.** The handler bumps the attempt counter and then reads the already-bumped value back from the Svelte `$derived` store. First miss says "1 attempt(s) left", second miss locks the payment with "3/3". Users get 2 tries, not 3.
2. **Resend resets the attempt counter**, so the lockout can be dodged forever.
3. **€0.00 payments.** `0.001` passes the `> 0` check, then gets rounded to `0.00` and can be signed.
4. **No funds check.** A €100,000 payment from €3,284.12 goes through. The balance ends at -€96,715.88.
5. **Two tabs lose a payment.** Each tab writes its whole in-memory transaction list back to localStorage, so the last tab to sign wins and the other payment disappears.
6. **Forged session accepted.** The route guard only checks that `ebank.session` exists. Typing `{"username":"bob"}` into sessionStorage gets you into Bob's account.
7. **No session timeout.** `loginAt` is stored and never read.
8. **IBAN checksum isn't validated.** `EE00 0000 0000 0000 0000` is accepted.
9. **No length limit on recipient name.** SEPA allows 70 characters, the form takes 500+.

Some of these (6 and 7) come with the territory for a frontend-only demo. I still keep the tests because the same checks would matter against a real bank.

## A few decisions

- **Production build, not the dev server.** Vite dev serves dependencies from `/node_modules/.vite/deps/`, while the build has hashed chunks. Chunk failure tests only mean something against the build.
- **Fresh browser context per test.** Each Playwright test gets its own storage, so tests can run fully in parallel with no cleanup step and no ordering problems.
- **Known bugs are `test.fail()`, not `skip`.** A skipped test tells you nothing. An expected failure keeps checking, and tells you when the bug is fixed.
- **I checked that each expected failure fails for the right reason.** I ran the known-defect tests once with the markers removed and read each error, so none of them is "expected to fail" because of a typo in a locator.
- **The SMS code is read from the on-screen banner.** In a real system this would come from an SMS gateway stub or a test-only API. The page object hides that, so only `readSmsCode()` would change.
- **I swapped PDF parsers.** I started with pdf-parse 1.1.1. Its bundled pdf.js is from 2018 and threw "bad XRef entry" on jsPDF output now and then, so `unpdf` (current pdf.js) replaced it.

## CI

`.github/workflows/e2e.yml` checks out this repo and the upstream app side by side, typechecks, runs the suite on Chromium and uploads the HTML report. It also runs every Monday so upstream changes to the app show up even when nobody touches the tests.
