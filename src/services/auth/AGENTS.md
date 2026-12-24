# Auth (`src/services/auth/`)

- Keep `auth-attempt` durable: a login that finishes in the browser has to reach the standalone
  window. Email OTP and redirect completion must persist the same IDB session shape.
- Pass a login between contexts only through durable IndexedDB state and its watcher, never through
  `BroadcastChannel`, service worker messages, a popup or a single-instance lock: a frozen PWA
  misses them.
- Pending `auth-attempt` expires after `AUTH_ATTEMPT_TIMEOUT_MS` via `reconcileAuthAttempt` (which
  clears it and sets `LoginResultMissing`), not immediately on visibility; keep no Cancel button and
  no abandoned-login notice.
- Keep `authError` in memory only — its `context` can hold personal data (e.g. `email`,
  `patron_status`), so never persist it to IndexedDB.
- Verify and refresh only through `resolveAuth()`; refreshes serialize on `withAuthLock`.
- Decryption failures throw `ForceLogoutError` and must route through `logout(error.type)`.
