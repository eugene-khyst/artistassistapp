# Cloud Sync & Validation (`src/services/cloud/`)

- Detect edits with the canonical state hash, never a provider revision — revisions churn without
  content changes (revision equality is only a fast path to skip downloading). Treat cached remote
  IDs as hints and fall back to lookup: `stateFileId` falls back to `findFile`, and `rootFolderId`
  falls back to `findAppRoot` in repair and disconnect (`resolveRemoteSyncStateFile` treats a
  missing cached root folder as missing remote data).
- Keep the `[cloud-sync]` console logs in production.
- Upload the state file last, as the commit point, so it always matches what was hashed. Serialize
  cloud state from the complete `image-metadata` set, never filtered by local blob health: a photo
  that must be uploaded and cannot be materialized aborts the sync, while a locally unreadable photo
  already present remotely stays repairable from the cloud copy.
- Downloads do not trust local metadata: fetch a photo unless its blob reads completely and matches
  its digest. Image blobs are content-addressed staging, so re-uploading after a failure is safe.
- Manual repair never calls provider create APIs. It tries matching files newest-first, verifies the
  digest, and changes only the local blob cache, so the state hash stays unchanged. Normal downloads
  distinguish a vanished remote file from invalid bytes; manual repair reports both as unavailable.
- Blocking conflicts never offer disconnection. Their in-memory Postpone suppresses background sync
  for the tab session and explicit sync clears it; update-notification dismissal is separate.
- Disconnect must work without cached sync state, and moved-out items must survive it. Google
  read/delete paths never create the root; only upload may.
- `ImageUnreadableError` maps to `LocalImageUnreadable` at the cloud boundary. ZIP import/export is
  local-only, validates entries and image digests before replacing local state, and export fails
  open, omitting unreadable photos and their color mixtures.
- `src/services/validation.ts`: keep Valibot confined to external JSON validation. Custom-brand JSON
  and cloud shapes omit derived color fields (`rho`, `k`, `s`, `isWhite`);
  `fromCustomColorBrandSource` reconstructs them (along with `warmth`) at the persistence boundary.
