# IndexedDB (`src/services/db/`)

- **`image-metadata` decides which photos exist; `image-blobs` is best-effort byte storage.**
- Read blob records by primary key, never through an index: `index.get()`/`getAll()` return an
  unreadable blob on iOS 18.4.x ([292142](https://bugs.webkit.org/show_bug.cgi?id=292142)).
- Write only fresh bytes. Re-storing a blob read back from IndexedDB loses its file
  ([240216](https://bugs.webkit.org/show_bug.cgi?id=240216)), which is why `touchImage` updates
  metadata alone.
- Migrations run inside `withWebLock` so concurrent tabs cannot race. A migration needing
  non-IndexedDB awaits does that work in `prepare`, outside any transaction.
- Never recreate or delete a retired store in `LegacyArtistAssistAppDB` automatically; migrations
  empty them. Migration 006 may leave metadata without a blob when legacy bytes cannot be copied.
- Recent Photos does not hash or filter blobs, so photos are never hidden or auto-deleted; a missing
  or undecodable blob surfaces through the card's unavailable state. Do not add an availability
  cache or a background scan.
- Don't wrap IndexedDB calls in `try`/`catch`, or join unrelated operations into one transaction,
  for generic failure safety. Use a transaction where it removes code or enforces a real
  atomicity/CAS invariant (e.g. `saveRepairedImageBytes`, `saveStyleImage`/`discardStyleImage`,
  `replaceLocalStateFromCloud`, `saveAuthSessionIfUnchanged`).
- Integrity-sensitive reads fully read and hash the bytes; `readImageBytes` reports missing,
  unreadable or mismatched bytes as `ImageUnreadableError`. Manual repair checks metadata and writes
  a fresh blob in one transaction, so it cannot resurrect a concurrently deleted photo.
- A configured style image is checked against the digest in app settings rather than hashed; if its
  record, digest or decoding is invalid, remove the record and the setting atomically while leaving
  the custom style slot available for choosing a replacement.
