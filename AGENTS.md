# AGENTS.md

Rules for AI coding agents working in this repository. Read the code for how things work; read this
for what you must not break.

Keep this file concise and limited to repository-wide instructions, constraints and non-obvious
invariants. Put subsystem-specific invariants in a scoped `AGENTS.md` near the code; never retell
behavior, structure, types or details already clear from code or enforced by ESLint/TypeScript.

## Scoped Guides

`src/services/` is pure business logic (no React). Read the scoped `AGENTS.md` before changing files
in its area (or its paired stores/components):

- [src/stores/AGENTS.md](src/stores/AGENTS.md) — Zustand slices, cross-tab sync, init, image editing
- [src/services/canvas/AGENTS.md](src/services/canvas/AGENTS.md) — `Canvas`, `CanvasMode`,
  `useZoomableImageCanvas`
- [src/services/image/AGENTS.md](src/services/image/AGENTS.md) — Image/color packages, `DrawImage`,
  interpolation, Upscale/Restore rules
- [src/services/ml/AGENTS.md](src/services/ml/AGENTS.md) — ONNX models, WASM `.gz.bin`, WebGPU,
  processed-image cache, tiling
- [src/services/cloud/AGENTS.md](src/services/cloud/AGENTS.md) — Cloud sync, repair, ZIP,
  `src/services/validation.ts`
- [src/services/db/AGENTS.md](src/services/db/AGENTS.md) — IndexedDB schema, WebKit quirks,
  migrations, style image storage
- [src/services/auth/AGENTS.md](src/services/auth/AGENTS.md) — Auth sessions, login handoff,
  `resolveAuth`, `ForceLogoutError`

## Commands

```bash
npm run dev          # local services, no service worker
npm run build:dev    # production bundle against .env.development
npm run preview      # the built bundle, with the service worker
npm run test         # everything except the browser project
npm run test:browser # WebGL tests (Playwright Chromium + SwiftShader)

# Maintainer only. Never run these.
npm run lingui:extract
npm run translate
```

Fix lint, license headers and formatting with `npm run lint:fix` and `npm run format:write` rather
than by hand.

After a Lingui or SWC upgrade, run `npm run build`: `npm run test` skips Vite and the Lingui SWC
plugin, so tests and lint pass while the deploy breaks. When `@swc/core` changes, rename its
version-pinned `allowScripts` entry in `package.json`.

`dev` and `preview` both serve `localhost:5173`, so IndexedDB — auth included — survives between
them: use `build:dev` + `preview` to exercise the production bundle and service worker against local
services, then return to `dev` without logging in again.

Put tests in `test/`, mirroring `src/` (never under `src/`), and name WebGL2 tests
`*.browser.test.ts`. `npm run test` omits the browser project because the deploy environment cannot
install Chromium; the pre-commit hook runs both. Never assert on console output — silence logged
failures with a spy. Mock at the unit's boundary and assert the values a mock was called with.

## Change Discipline

Never fix a reported symptom in isolation. Trace the affected flow end to end, identify its
ownership boundaries and invariants, and check how the fix interacts with every caller and with the
rest of the current diff. Then make the smallest coherent change that fits the existing design. Do
not propose or perform broad rewrites, architecture changes, or data-model changes unless the
current design demonstrably cannot satisfy the requirement and the maintainer approves that scope.

Do not inspect, assess, or report the Git index or staging status unless asked. The index is
intentionally stale during iterative work; review the working tree.

Never commit: the maintainer commits each change whole. Describe a change as one set of edits, never
as a sequence of commits. Review findings are for discussion; edit code only when asked to fix them.

`@eugene-khyst/artistassistapp-color-mixer` and `@eugene-khyst/artistassistapp-image-processing` may
depend on a local `.tgz` while a change to the package is tested here before it is committed and
pushed. Never report that dependency. To switch back to the published package, run
`npm i <package>@<version>`: a bare `npm i` keeps a locked `.tgz` whose version fits the range.

## React Query Data Shape

- Fetchers consumed by hooks return plain arrays (or plain objects), never `Map`s, so RQ's
  `structuralSharing` preserves refs across refetches. Rebuild `Map`s in `select` with `indexById`.
- Keep `select` identity stable: pass the helper directly under `useQuery`; for `useQueries`, define
  a module-scope adapter (e.g. `indexColors` in `useColors.ts`), since TS cannot propagate the
  `queryFn` type to the per-query `select` generic. Wrap `combine` in `useCallback`.
- Pass stable collection props (see `selectedBrands` in `ColorSetChooser.tsx`; `Form.useWatch` is
  already reference-stable).
- In `useSelectedCatalogItem`, `defaultPredicate` keeps an item selectable without letting it become
  the default. `fetchColorsBulk` is store-only (no React Query) and keeps its `Map<string, Map<…>>`.

## Web Workers

- When the signal passed to `.run(operation, signal?)` aborts, the worker is terminated and the next
  call creates a fresh one — so **never pass a signal to a state-holding worker** unless losing that
  state is the right answer to abort, as it is for inference.
- Transfer `ImageBitmap`s with Comlink's `transfer(image, [image])` so they move instead of cloning.
  The main-thread reference is neutered afterwards (do not `close()` it); the worker closes it.

## Internationalization

- All user-facing strings use Lingui macros (`t`, `defineMessage`, `<Trans>`, `<Plural>`). Source
  locale is `src/locales/en.po`. Leave `.po` files alone; never inspect or report missing entries.
- Punctuate per block, not per string: a one-sentence block (heading, `Empty` description, one-line
  caption/label) takes no period; two or more sentences are punctuated normally. Keep a colon when
  introducing a list.

## PWA & Vite

- Keep COEP/COOP headers for `SharedArrayBuffer` (needed by ONNX WASM threading).
- There are no Pages Functions: `public/_redirects` routes `/login/callback` to the SPA; the service
  worker serves the app shell for SPA navigations and handles `POST` only for `/share-target`.
- Requests with `Authorization` or `cache: no-store`, and all requests to the auth origin, must
  bypass runtime caching. Persist everything in IndexedDB — never use `localStorage`.
- Use `@/` for imports outside the current folder (ESLint enforces `../`; existing `./subfolder/`
  imports are legacy). Centralize env values and shared data-request timeouts in `src/config.ts`,
  and keep `.env` / `.env.development` aligned (`VITE_APP_URL` is also the ID-token audience).

## Styling

- Global styles live in the three layers imported by `src/index.css` (`base`, `antd-overrides`,
  `utilities`); per-component styles live in co-located `*.module.css`.
- Prefer AntD CSS variables (`--ant-padding`, `--ant-color-bg-elevated`) over hardcoded values or
  `theme.useToken()`.
- **AntD 6 injects its CSS-in-JS into `<head>` at runtime, after bundled CSS, so an override at
  equal specificity loses by source order.** Use `!important` when overriding properties AntD
  touches (`width` on Select/Input/Cascader, `margin` on Form.Item/Divider/Slider, `padding` on
  Modal/Drawer/Card body slots, `color` on Typography/`.anticon`, `background-color` on Card/Tabs
  nav). Inline `style` is exempt.
- Pass dynamic values as CSS custom properties on `style` typed via `CssVariables` instead of
  computing pixel values in JS. Fill remaining tab space with `flex: 1; min-height: 0` inside a
  `u-tab-view` column — never subtract a toolbar height from `100dvh`.

## Code Conventions

- **No comments:** never add a comment, not even a one-line WHY. Put the reason into a name (type
  guard, named intermediate, candidate, factory). Leave the maintainer's comments as they are.
- Prefer the leanest TypeScript construct that compiles: no unneeded callbacks, options or defensive
  typing. Non-null assertions are allowed.
- `[]` explicitly clears an array and `null` explicitly clears a non-array value. `undefined` never
  means clear: it leaves the value unchanged in an update, or selects the default otherwise.
- No `.then()` chains. Use `async`/`await`; where the surrounding function cannot be async, `void` a
  single fire-and-forget promise, and use a `void` async IIFE only for several awaited steps or
  local error handling.
