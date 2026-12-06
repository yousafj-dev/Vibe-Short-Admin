# VibeShort Admin Panel

A web admin panel for the VibeShort app. It reads and writes the
SAME Firestore data as the app (Firebase project
`quizistan-academy`, collections prefixed `vibeshort_`) — nothing
is copied or moved.

## What it does

- **Login** — Firebase Auth (email/password). Only the admin
  account can enter: the check is the app's own rule,
  `vibeshort_users/{uid}.role == 'admin'`. Anyone else is told
  they are not authorized and signed out.
- **Dashboard** — real counts: users, videos, pending
  withdrawals, open reports, total views, coins sitting in user
  wallets.
- **Withdrawals** — approve (paid) / reject, using the app's
  exact flow: the request, its ledger hold in
  `vibeshort_transactions`, and the wallet cache are updated in
  one batch, and an entry is written to `vibeshort_audit_logs`.
- **Reports** — resolve / dismiss with a recorded decision;
  remove a reported video (the app's moderation action:
  `moderationStatus: 'removed'`).
- **Users** — search, wallet balances, suspend / restore (the
  app's own block mechanism: `status: 'suspended'` with a
  recorded reason).
- **Videos** — list, remove (moderation), or permanently delete
  the Firestore document.

## Run it

```bash
npm install
npm run dev    # local development
npm run build  # production build check
```

## Go-live

Import this repo in Vercel (framework: Next.js) — no environment
variables are needed; the Firebase web config lives in
`lib/firebase.ts` (copied from the app). Access control relies on
the Firestore security rules plus the admin gate in this panel,
so the project's rules must allow the admin account to read/write
the `vibeshort_*` collections (the same access the in-app admin
panel already uses).
