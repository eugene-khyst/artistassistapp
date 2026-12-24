# Canvas (`src/services/canvas/`)

- Keep the `visibilitychange`/`pageshow`/`focus` listeners in the base `Canvas`: they recover from
  bitmaps the browser discarded while the tab was hidden.
- Reset selection state owned by a `CanvasMode` (polygon vertices, crop rectangle) only in
  `onImagesLoaded`. Never reset in `activate`/`deactivate` — toggling "Original" deactivates the
  mode and must not discard the user's selection — and never bridge a store revision into a mode to
  reset it. `CompositeCanvasMode` replays `onImagesLoaded` for an inactive delegate when it next
  activates, so the delegate always has a context and the reset never sees a zero image dimension.
  Store-side editor controls reset on editor switch instead, except `cropAspectRatio` and
  `expandControls`, which shape the live overlay and reset only with the whole editor (`clear`).
- Pass a stable `sourceImageKey` to `useZoomableImageCanvas`: change it when the underlying source
  image changes, keep it stable while regenerating derived images so the user's viewport survives.
