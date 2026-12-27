# Stores (`src/stores/`)

Invariants that are not obvious from a single slice.

## General & Sync

- Register every new synced durable store in `STORE_RELOADS` (`src/stores/sync/store-reloads.ts`).
  Its order encodes the `custom-brands` → `color-sets` dependency, and tokens advance only after a
  successful reload so failures retry on the next wake.
- Cross-tab sync is wake-based (`visibilitychange`/`pageshow`), not broadcast. Persist a field for
  another tab to read only when another tab must react to it.
- Route post-init local mutations to synced state through `persistChange`, never a direct DB write
  (the sole in-store exception is saving a URL-imported color set in `initApp` before store change
  tokens are loaded).
- Let `saveAppSettings` own settings writes: never duplicate the update in memory and never add
  optimistic synchronization or versioning. An IDB write failure is fatal. (The only exception is
  atomic `style-image` + `app-settings` updates in `style-transfer-slice.ts`.)
- Image-derived slices register `{abort, clear, onMetadataChange}` with
  `registerOriginalImageDependency` instead of being enumerated by image selection. Editors register
  `{open, reset, clear, restore}` with `imageEditorControls`. Keep both inversions:
  `edit-image-slice` must not know an editor slice (`app-slice` loads persisted settings into
  `Crop`, `Expand` and `Sharpen`). `open` runs when an editor becomes active; `reset` runs when it
  closes or its command is undone; `clear` runs on whole-editor reset for state that survives an
  editor switch; `restore` puts back the controls for a history entry.
- Guard `OnnxModel` setters by object identity, not `id`, so a React Query refetch can propagate
  changed metadata for the same `id` into the active pipeline.
- Standalone ONNX-derived slices (`outline-image-slice`, `painting-image-slice`,
  `style-transfer-slice`) invalidate through their setters: changing model, style or input aborts
  and clears derived output; loaders no-op while already loading, commit only if their
  `AbortController` is still current, and close stale `ImageBitmap`s. Image-editor ML slices instead
  re-check model identity after inference and throw an abort error.
- `original-image-slice` downscales to 2K once at load; downstream worker slices operating on
  `originalImage` resize to SD locally before invoking workers (`adjust-colors-slice` operates on
  full-res `imageToEdit` and resizes to 2K before its percentile worker).
- Leave `activateLatestColorSet` unawaited at the end of `loadColorSets`, so no reload path makes
  `initApp` block on color data, and keep the identity re-check before it commits: an in-form save
  changes the latest color set without bumping the reload revision.
- Save a color set imported from a link, or promoted from Limited Palette, at once as an ordinary
  color set. Never keep it only in memory: it has to survive the login redirect.
- Bump a `*ReloadRevision` counter only inside the slice's IDB reload action, so external
  replacements re-prefill the form while in-form saves never clobber edits in progress.
- `initApp` must always reset `isAppInitializing`. Bootstrap side effects go through
  `runInitStepSafely` and queue failures with `addInitError` rather than blocking render;
  `UnhandledRejectionHandler` drains that queue once on mount, so it is pre-mount-only.

## Image Editing

- An `EditImageCommand` carries the editor controls that produced it rather than values derived from
  them, except cached worker/ML outputs (`WhiteBalanceLevels` for Auto and Percentile white balance,
  masks, inpaint/expand patches and full-image ML results) and derived patch rectangles.
  Selection-consuming editors (`Crop`, `CorrectPerspective`, `RemoveObjects`, `Expand`) clear
  consumed geometry on `restore` unless restoring from `undoneEditImageHistory`.
- Keep `edit-image-command.ts` free of the WebGL applier in `edit-image.ts`, or every editor slice
  pulls it into its module graph.
- Consecutive edits from one editor must not compose (saturation 120 then 130 would replay as 1.56).
  Add such an edit with `preview`, which marks it replaceable: the superseded command stays in the
  history for undo but is never applied. Use `execute` wherever two edits do compose, as they do for
  Crop, Correct perspective, Expand, Remove objects, Rotate clockwise and one-shot ML editors.
- Preserve the identity of `imageBeforeLastEdit` across successive edits from one editor — it keeps
  the percentile worker cache warm and is what the Adjust Colors white-point picker samples.
- Adjust Colors (and Rotate angle) preview on slider release (`onChangeComplete`), never while
  dragging, so no editor controls are debounced. One release is one history entry. Reopening Adjust
  Colors for a new adjustment, or undoing all Adjust Colors edits under an open editor, turns white
  balance off so the opening preview always belongs to the first adjustment (reopening while an
  Adjust Colors edit is still last restores it).
- A failed or canceled edit may restore controls from the applied replaceable command, but must not
  reset an unapplied value the user just set. Reset such controls only after a history change or an
  explicit editor transition.
- Before an editor transition resets controls backed by `appSettings`, await
  `waitForAppSettingsSave`. Reserve its transition token before asynchronous work; only the latest
  transition may select or open an editor, while successful whole-editor cleanup remains
  unconditional.
- `hasEditedImageAlpha` and `exportEditedImage` answer different questions and must not be merged:
  save preserves the source format, alpha detection covers every alpha-capable type.
- Call `exportEditedImage` only to save the result: it marks the current edits as saved, so
  replacing the image no longer asks to discard them.
- A command's result blob is internal transport — `applyEditImageCommand` decodes it straight back
  and save re-encodes from the bitmap — so pick a practical format per command (PNG for masks, WebP
  `quality: 1` for full-image ML outputs, JPEG where PNG is impractical).
