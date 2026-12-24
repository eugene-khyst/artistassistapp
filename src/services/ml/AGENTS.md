# ML & ONNX (`src/services/ml/`)

## Catalog, Packaging & Licensing

- Catalog JSON carries identity and inference metadata only. Labels, descriptions and scores live in
  the app (`OnnxModelSelect.tsx`), keyed by `id`, so they can be translated.
- Keep ONNX Runtime WASM bundled locally from `onnxruntime-web`; never point it at a third-party
  CDN.
- Ship that WASM as `.gz.bin` and decompress it in the inference worker: Cloudflare Pages rejects
  files over 25 MiB, drops `Content-Encoding` from `_headers` and compresses again; servers send
  `.gz` with `Content-Encoding`; the service worker skips an extension without a MIME type. Never
  pin `onnxruntime-web` to keep the WASM small.
- Ship a model only when the licenses of both its code and its weights allow commercial use; read
  the license inside the checkpoint archive too. A training dataset's terms are not a blocker.
  Credit every shipped model in `public/THIRD-PARTY-NOTICES.txt`.

## Sessions & WebGPU

- Keep WebGPU off by default (`DEFAULT_APP_SETTINGS.webGpu`): it broke images for some users. Set
  `webGpu` explicitly in tests rather than relying on the default.
- Pin a model off WebGPU with `webGpu: false` in the catalog JSON, never by branching on its `id` in
  code.
- A new inference cancels the running one. Never queue them instead: runs already share one worker
  thread, so a queue only holds a second set of weights and makes a tab wait behind an upscale.
- Never retain model bytes for a run-time fallback, and never add one: a failed run fails the job,
  and the user turns WebGPU off via the error notification (`UnhandledRejectionHandler`) or Help.
  Operations WebGPU cannot run already use the CPU inside the same session.
- One ONNX session exists at a time, so a nested `withInferenceSession` kills its own parent: inside
  the callback use `transformImageInSession` with the supplied `run`, never `transformImage`.

## Processed-Image Cache

- Pick the cache wrapper (`withProcessedImageCache` vs `withProcessedImageBlobCache`) that matches
  what the slice already stores, so a cache hit never re-encodes. Skip the cache for image-editor
  commands: their result blobs live in undo history and `edit-image-slice` caches what it renders.
- Keep `processedImageKey` (`src/services/db/processed-image-db.ts`) rest-destructured, so a new
  model field joins it by default and the worst case is a needless re-run, never a stale image.
  Strip only non-inference catalog metadata (`priority`, `freeTier`) or fields encoded in another
  segment (`webGpu`). The provider segment records the configured setting
  (`appSettings.webGpu && model.webGpu`), so turning WebGPU off re-runs the model. The style image
  is an input: its digest belongs in `digests`.
- Keep presentation fields out of the model JSON; renaming one there invalidates every cached image.
  Pre- and post-processing live in code, which the JSON cannot express, so bump
  `PROCESSED_IMAGE_CACHE_VERSION` when changing them.
- The cache is derived data: keep it out of cloud sync, ZIP export and `store-changes`. Callers pick
  the encode format (PNG for line art, the JPEG default for photo-like output).

## Tiling (`tiled-image-transformer.ts`)

- `tiled-image-transformer` tiles for both Upscale and Restore. Its `tileCoreSize` default must stay
  the same budget `getModelInputDrawImageParamsSupplier` applies, or a model without `maxPixelCount`
  gets its tiles resized behind the tiler and the source rectangles read the wrong region.
- Pass a tile through `padTile` before inference and never let the model's own resize run: pad by
  edge replication with smoothing off, so the core keeps landing on whole output pixels and no
  invented border reaches the model.
- When feathering (Restore), keep the ramp at twice the halo and draw the full padded tile: the ramp
  then ends exactly where the previous tile's padding does. A wider halo is not a substitute.
