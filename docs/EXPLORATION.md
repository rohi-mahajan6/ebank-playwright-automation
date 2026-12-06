# e-Bank exploration notes

Written while poking at the app before writing any tests. Source read from
`../ebank-app/src`, behaviour checked in the browser against `vite preview`.

## How the app is put together

- SvelteKit with `adapter-static`, `ssr = false`. Pure client-side app.
- **No backend.** Login is checked against a hardcoded array in
  `src/lib/users.js`. Passwords ship in the JS bundle.
- Session = `sessionStorage['ebank.session']` (JSON with username, displayName,
  phone, iban, loginAt). Per tab. Gone when the tab closes.
- Data = `localStorage['ebank.<username>.transactions|cards|messages']`.
  Seeded on first login, shared across every tab in the browser.
- Route guard lives in `+layout.svelte`: if there's no session and the path
  isn't `/login`, redirect to `/login`. It only checks that *something* is in
  sessionStorage.

So "backend" checks in this suite mean reading localStorage. That's the
system of record here.

## Login (`/login`)

- Username is trimmed and compared case-insensitively. Password is exact.
- Wrong creds: "Invalid username or password." Same message for unknown user
  and wrong password (good, no user enumeration).
- No lockout after repeated failures. No rate limit.
- Logged-in user hitting `/login` is bounced to `/overview`.
- Logout clears the session and the pending payment keys. localStorage data
  stays, on purpose.
- There is no session timeout. `loginAt` is stored but nothing reads it.

## Overview / statement (`/overview`)

- Balance card shows the first *active debit* card balance, not the sum of
  transactions. Seeded: €3,284.12.
- Statement shows the latest N transactions. N is a "Show" select: 5 / 10 /
  25 / 50, default 10. That's the only paging there is: no next/prev.
  15 seeded rows, so 25 and 50 both show all 15.
- Empty list renders a single "No transactions" row.
- New transactions are prepended (newest first).

## Exports

- **PDF**: jsPDF + autotable, `statement-YYYY-MM-DD.pdf`. Title, holder name,
  IBAN, generated time, a table and "Net total: €x".
- **Excel**: SheetJS, `statement-YYYY-MM-DD.xlsx`, two sheets: `Statement`
  (Date, Payee, Category, Amount as a number) and `Meta` (holder, IBAN,
  generated).
- Both export **all** transactions, not just the visible page. Worth testing,
  since it's easy to break.
- Both libraries are lazy-loaded with `import()`. If the chunk fails to load,
  the page shows "PDF export failed: ..." in `export-error`.

## Payments

`/payment/new` → `/payment/preview` → `/payment/sign`

- Form validation (client side only):
  - name required (no max length, no character rules)
  - IBAN required, regex `^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$` after removing
    spaces. No checksum (mod-97) check.
  - amount required, finite, > 0, <= 100,000. Rounded with `toFixed(2)`
    *after* validation.
  - description maxlength 140, reference maxlength 35 (HTML attribute only).
- Pending payment kept in sessionStorage, so "Back to edit" refills the form.
- Preview → "Confirm & sign" creates a 4-digit code and shows it in an "SMS"
  banner.
- 3 wrong codes → payment cancelled, pending data wiped.
- "Resend code" makes a new code and resets attempts to 0.
- Success: transaction prepended with negative amount, debit card balance
  reduced, both written to localStorage.
- No balance check. You can pay more than you have.

## Things that look like bugs (to pin down in tests)

1. Amount `0.001` passes the `> 0` check and then rounds to `0.00`. You can
   sign a €0.00 payment.
2. No insufficient-funds check. Paying €100,000 from a €3,284 balance works.
3. Session is never checked for age. A forged or stale session object in
   sessionStorage is accepted as long as it has a username.
4. "Resend code" resets the attempt counter, so the 3-try limit can be
   bypassed indefinitely.
5. IBAN check is format-only. `EE00 0000 0000 0000 0000` is accepted.

## Other pages

- Cards: 3 seeded cards, one blocked. Read-only.
- Messages: 4 seeded, 2 unread. Opening one marks it read; "Mark all as read"
  disables itself when nothing is unread. Unread badge in the header.
