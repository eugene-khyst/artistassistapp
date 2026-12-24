# Image Processing (`src/services/image/`)

- Image processing filters and shaders live in `@eugene-khyst/artistassistapp-image-processing`;
  change them there rather than copying modules back into the app. Import each module by subpath.
- Color constants, `ColorMixer` factories and matching belong in
  `@eugene-khyst/artistassistapp-color-mixer`; change them there. Never make up for a missing
  `ColorMixer` feature by creating many mixers here. The one exception is Limited Palette's
  `createTwoLayerColorMixers` call in `color-quantization.ts`, for media that layer but cannot mix.
- Compare your mix samples photos in `compare-mixture.ts` and runs trial comparison in
  `@eugene-khyst/artistassistapp-color-mixer` (called from `CompareMixtureDrawer.tsx`). Wrong advice
  for a mixture saved by an older color mixer is accepted in Compare your mix only; report problems
  with old saved mixtures everywhere else.
- Check the painting model's output shape here before passing strokes to `renderBrushStrokesWebGL`.
- Use `DrawImageSource` from `utils/graphics` everywhere, and chain `DrawImage.*` suppliers through
  the `drawImage` option of `drawImageToOffscreenCanvas` and `imageToBlob` rather than computing
  crops at call sites (low-level compositing onto an existing canvas in `tiled-image-transformer.ts`
  and `splitter.ts` uses `ctx.drawImage`).
- Convert a filter's canvas to `ImageBitmap` only where something takes ownership: slice state that
  later closes it, or a Comlink call (`OffscreenCanvas` cannot cross a worker boundary). Convert
  with `transferToImageBitmap()`, never `createImageBitmap(canvas)`, which copies.
- Only `Interpolation.Lanczos` scales its kernel with the reduction factor, so linear and bilinear
  alias when minifying and are upscale-only. `removeBackground` resamples its mask with
  `Interpolation.Bilinear`: a soft matte must not ring, and the mask is normally upscaled. That is
  settled — never propose Lanczos there.
- Keep `UPSCALE_TILE_HALO` wider than the model's 34px receptive field, so a tiled result matches an
  untiled one and needs no feathering. Keep the factors integer divisors of the model's 4x, or core
  boundaries stop landing on whole output pixels and seams return. A model with a wider receptive
  field cannot be tiled at all.
- Restore feathers instead, because channel attention pools over the whole tile and no halo makes a
  tiled result match. Keep feathering on for every Restore model (the deblur models leave a
  one-level step at butted tile edges), and run one pass — never denoise at several scales or blend
  several passes, which only blurs.
