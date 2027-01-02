# CLAUDE.md

Guidance for an agent working here; the rules come first, because they are the
ones broken by accident.

## Gas Town rules

- `make gate` must pass — `npm ci`, lint, typecheck, build, the built-server
  smoke test, the unit suite and `make deploy-check` (Go), with no network
  access to any cloud and no secrets. The landing gate
  (`.forgejo/workflows/gate.yml`) runs the same command on a `land/**` branch.
- You never have cloud credentials and never deploy. Do not run `gcloud`,
  `pulumi` or any other cloud CLI, and do not add a secret, key or token to the
  repository. Deployment is done by the devops system's release bot, which tags
  `v*` and deploys production; agents still hold no cloud credentials, run no
  cloud command and push no tag.
- The container contract the deploy system relies on: root `Dockerfile`, the
  server listening on `$PORT` (8080), the health route `/api/health`, and no
  baked secrets.
- Keep changes small and tested. Do not bump a major version beyond what your
  bead names.
- Never push to `main`. A branch is landed by the landing worker.

## Commands

Only targets that exist in the `Makefile`; `make help` prints the full list. A fresh
checkout or worktree needs no setup first: `lint`, `typecheck`, `build`, `test` and
`presubmit` run `npm ci` themselves when `node_modules` is missing or older than
`package-lock.json`.

```bash
make gate          # ci-install -> check -> build -> smoke-built -> test -> deploy-check: exactly what CI runs
make smoke-built   # the built standalone server answers the explorer page (part of the gate)
make check         # lint + typecheck (`make presubmit` runs that pair alone)
make test          # the unit suite (`vitest run`)
make dev           # the development server
make build         # `next build`
make integration INTEGRATION_URL=<url> [EXPECT_SHA=<commit>]   # a deployment (STAGING_URL= also works)
make integration-prod PROD_URL=<url> [EXPECT_SHA=<commit>]      # the same read-only suite against prod
make flight-check FLIGHT_URL=<url>                              # a real browser flies the deployed page
make deploy-check  # the Go deploy program's tests and `go vet`
```

`make integration` is deliberately not in `gate`: it needs a deployment to call.
`make deploy-check` is part of `gate`, so running the gate needs Go and the
Forgejo Go registry `deploy/go.mod` resolves through. `make integration` installs
its own dependencies and checks `INTEGRATION_URL` (or `STAGING_URL`) first,
because the staging workflow runs it in a fresh checkout.
`npm run make-og-previews` (no Make target) redraws `public/og/` after a place
changes.

## Layout

- `src/lib/` — the logic, pure where it can be, and where the tests live. Each
  file's header comment says what it is, and this guide does not repeat them.
- `src/components/ui/` — the React controls and page furniture.
- `src/app/` — the App Router. `FractalExplorer.tsx` is the whole client page
  (its state, effects and handlers), `page.tsx` writes the head, and `api/`
  holds the `health`, `version` and `og` routes.
- `tests/integration/` — the checks that call a deployed app.
- `tests/browser/` — the real-browser flight check (`make flight-check`).
- `scripts/` — `make-og-previews.mjs` (which writes the committed `public/og/`
  previews) and `make-og-card.mjs` (the social card and the icons).
- `deploy/` — the Pulumi program a release runs; see `deploy/README.md`.

Stack: Next.js (App Router), React, strict TypeScript, Tailwind, Vitest.

## Invariants

Six things the suite holds the code to. Breaking one fails the gate.

1. **A kind's `trapDistance` is the least distance to the trap over its own
   `orbit` points, from the second on.** `orbitTrap.ts` defines the shapes and
   `trapDistanceFor`; the escape-time kinds share `escapeTimeTrap` in
   `mandelbrot.ts`. `trapDistance.test.ts` holds each one to that walk.
2. **`escapeInfo` and `orbit` are the same walk as `iterations`.** A kind's
   count, the Math card's probe and its orbit plot must agree, and
   `escapeInfo.test.ts`, `orbit.test.ts` and the pixel parity in
   `mathProbe.test.ts` say so.
3. **Every `FRACTAL_TYPES` id has a `FRACTAL_MATH` descriptor.**
   `fractalMath.test.ts` fails an id with none, and an empty blurb.
4. **A picture is counts coloured; a colour change repaints from the counts
   already kept.** Every render goes through `renderRgba` — `countRgbaRows`,
   then `colourRgbaRows` — which the renderer, the thumbnails, the export and
   the previews share. A change of scheme, Reverse or Shift calls
   `FractalRenderer.recolour`, which answers `false` when it holds no buffer of
   the asked mode and shape, and the caller must then render. `COLOUR_ONLY_KEYS`
   is `s`, `r` and `o`; the key `m` (an orbit trap) is **not** colour-only, so
   turning a trap on or off is a render.
5. **Every control over the picture fades on one page clock.** After 3 s
   without input the controls fade and return on input, and a new control
   joins by carrying `data-chrome` on its outermost element, not by running a
   clock of its own. `useIdleVisibility` runs the one clock in
   `FractalExplorer.tsx`; a dialog, an open Look menu, an expanded Math card
   or keyboard focus on a control holds them up (`chromeHeld`). Fading is
   opacity and `pointer-events` only, so Auto-wander keeps running.
6. **`/api/og` draws nothing.** It answers `308` to the pre-built picture for
   the view (`ogImageFor`), so no request can spend a render.

## Adding a fractal

A fractal is a `FractalKind` module plus the entries the tests enumerate; the
failures say what is left.

1. `src/lib/<name>.ts` — the kind: an `id`, `iterations`, and `escapeInfo` and
   `orbit` (invariant 2), plus `trapDistance` if it is an escape-time set
   (invariant 1).
2. `FRACTAL_TYPES` and `resolveFractalKind` in `src/lib/fractalTypes.ts`. A
   fractal with a setting adds a `fractalVariants` descriptor, its
   `defaultVariant` and its `isVariantValue`.
3. `FRACTAL_MATH` in `src/lib/fractalMath.ts` (invariant 3), `defaultViewFor`,
   and the switcher row in `src/lib/helpEntries.ts` (it reads its names off
   `FRACTAL_TYPES`, so nothing to write). Two places no test makes you visit:
   `FRACTAL_NOUNS` in `src/lib/viewPreview.ts`, which names the fractal in a
   link's preview line (an id it lacks shows as the raw id), and, for a
   kind that is gone at something other than a radius of 2, `hasEscapeCircle`
   in `src/lib/orbitPlot.ts`, so the orbit plot does not draw a circle that
   marks nothing.
4. `src/lib/presets.ts` — at least one built-in view for it.
5. `src/lib/places.ts` — catalogue places, a `FEATURED_PLACE_IDS` entry (held
   to the flat-field guard in `places.test.ts`), and the whole-set place
   `wholeSetPlaceFor` looks for. A fractal whose real axis is the Mandelbrot
   set's adds itself to `REAL_AXIS_MATCHES_MANDELBROT`.
6. Run `npm run make-og-previews` and commit the new pictures under `public/og/`.
7. Run `make test`. Every test that enumerates the picker fails on the new id
   and names its own file. `plainPicture.test.ts`'s golden checksum is the one
   to regenerate by hand — and only from a tree known to be right.

A new _place_ is easier: add it to `PLACES`, run `npm run make-og-previews`, and
let `places.test.ts` say what else it wants.

## Tests

`vitest.config.mts` includes `src/**/*.test.{ts,tsx}` in a node environment — no
browser, no canvas package, no network — and `npm test` cannot reach the network,
because the integration tier has a config of its own. A test file that needs a
DOM opts in on its first line with `// @vitest-environment happy-dom` (the
harness is `src/__tests__/support/renderPage.tsx`); the default stays Node.

The flight check (`tests/browser/`) drives the system Chromium against a
deployed page through `vitest.browser.config.mts`. It is not part of `gate`
because no gate job has a browser, and it judges what it saw with
`src/lib/flightCheck.ts`.

- The `src/__tests__/*-panel.test.ts` files are older tests that read component
  **source text with `readFileSync`, comments included**, for what a DOM library
  cannot compute (layout, CSS) or to assert that a forbidden identifier is absent
  (`not.toContain("...")` over a component, or over every file under `src/`). A new
  test of what the page does renders it with `renderPage` under happy-dom. A comment
  naming such a token fails the gate: do not put an identifier in a comment without
  checking what the panel tests forbid.
- `src/__tests__/make-targets.test.ts` reads the `Makefile`: the target names,
  the `integration` prerequisites and the `check-integration-url` message are
  pinned, and that message must stay word for word the one
  `src/lib/integrationTarget.ts` gives.
- `src/__tests__/og-previews.test.ts` holds the committed `public/og` set to
  the catalogue: a place with no picture, or a picture no place names, fails.

## Deployment

Nothing below is an agent's to do; see the rules at the top. The workflows and
the release flow are described in `docs/architecture.md`, and `deploy/README.md`
covers the stack config and the variables the app reads at deploy time
(`src/lib/version.ts`).

`.forgejo/workflows/**` is this app's own copy of the devops templates, pinned
through the deploy library in `deploy/go.mod`; the release workflows run
`release` from the runner image, so no copy of the scripts lives here. The
workflows have been edited here since they were first copied (the `integration`
job is one such change) and `GT_BASE_KEY_FILE` is written into each workflow, so
check them rather than assuming they match. Change them only for a deliberate
release-flow change.

## Pointers

- `README.md` — the app as a visitor sees it, and how to run it.
- `docs/design/guided-exploration.md` and `docs/design/orbit-traps.md` — the
  designs of the page and the trap engine.
- `git log`, the beads database and the tests — why a thing is the way it is.
  This file carries no changelog on purpose.
