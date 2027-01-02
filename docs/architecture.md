# Architecture

## Summary

This repository is an interactive fractal explorer: a Next.js application, written in React and
strict TypeScript with Tailwind, that draws the Mandelbrot set and its relatives in the visitor's
browser. The visitor moves the picture with a wheel, a drag, a pinch or the keyboard, switches
fractal, colours it, reads the mathematics behind it, travels to named places, and shares the view
as a link. Every pixel is computed in the browser, so no request makes the server draw a picture;
the server answers a health route and a version route, and a shared link previews as a picture
built ahead of time. The app runs as a container that listens on `$PORT` and answers
`/api/health` ([README.md](../README.md), [Dockerfile](../Dockerfile)).

The source is split by role. `src/app` is the App Router: the page and its head, the client
component that holds the explorer's state, and the route handlers.
`src/components/ui` holds the React controls and page furniture. `src/lib` holds the logic — the
fractal formulas, the pixel pipeline, navigation, colour, and the codecs for views and places —
kept pure where it can be and tested in Node ([CLAUDE.md](../CLAUDE.md)). A picture is made in two
steps: a point of the plane becomes an iteration count, then the count becomes a colour
([renderRgba.ts](../src/lib/renderRgba.ts)). Because the steps are separate, a colour change
repaints the picture from the counts a finished render kept, without computing another orbit
([fractalRenderer.ts](../src/lib/fractalRenderer.ts)). The designs the page and the orbit-trap
colouring were built to are under `docs/design` ([guided-exploration.md](design/guided-exploration.md),
[orbit-traps.md](design/orbit-traps.md)).

## The main flow

```mermaid
flowchart TD
  request["Visitor's browser"] --> page["Next.js App Router: src/app"]
  page --> explorer["FractalExplorer.tsx: client page state"]
  explorer -->|"wheel, drag, pinch, keys, preset"| view["ZoomPanManager and view state"]
  view -->|"new view"| renderer["FractalRenderer"]
  renderer --> counts["per-pixel iteration counts"]
  counts --> colours["per-pixel colours"]
  colours --> canvas["canvas"]
  explorer -->|"scheme, Reverse, Shift"| recolour["recolour from kept counts"]
  recolour --> canvas
  explorer -->|"Copy link, address bar"| link["viewLink codec"]
  request -->|"/api/health, /api/version, /api/og"| routes["route handlers in src/app/api"]
  routes -->|"308"| preview["pre-built preview in public/og"]
```

## Where state lives

The view is page state: `FractalExplorer.tsx` holds the fractal, centre, zoom, colour and the other
values a picture is made of. The address bar carries the view as a link: `viewLink.ts` writes and
reads it, `historyController.ts` follows the drawn view with `replaceState` and pushes an entry for
each deliberate jump, and `journey.ts` records those entries so Back and Forward can walk them. The
browser's localStorage holds three things and nothing else: the saved presets
([presets.ts](../src/lib/presets.ts)), the Math card's shown, collapsed and expanded choices
([mathCard.ts](../src/lib/mathCard.ts)), and whether the Auto-wander hint has been shown
([wanderControl.ts](../src/lib/wanderControl.ts)). The server stores nothing: its route handlers
answer from the request and the deployment's environment, and no module under `src/app` or `src/lib`
writes to a file, a database or another service.

## The pages (src/app)

`layout.tsx` is the root layout: it sets the font, the page frame and the default head, built by
`pageMetadata` ([layout.tsx](../src/app/layout.tsx), [pageMetadata.ts](../src/lib/pageMetadata.ts)).
`page.tsx` is the home page's server component: it reads the request's search parameters, gives
`generateMetadata` the view a shared query link names, and renders the explorer
([page.tsx](../src/app/page.tsx)). The client page is `FractalExplorer.tsx`, marked
`"use client"`: it owns every value a picture is made of — fractal, variant, centre, zoom, colour
scheme, iterations, orbit trap, open dialogs — and the effects that build the renderer, attach
navigation, redraw at preview or full quality, cycle colours, and fade the controls
([FractalExplorer.tsx](../src/app/FractalExplorer.tsx)). The Manual Coordinates panel's state (its four boxes, their message and Apply) is in the `useManualCoordinates` hook ([useManualCoordinates.ts](../src/components/ui/useManualCoordinates.ts)), which the page calls for what a good Apply does to the view. The Julia boxes' state (the Real and Imaginary text, their error and the sync to a custom constant) is in the `useJuliaInputs` hook ([useJuliaInputs.ts](../src/components/ui/useJuliaInputs.ts)).

The `api/` directory holds the route handlers: `health` answers that the server is up
([health route](../src/app/api/health/route.ts)); `version` reads the deployment's own environment
values per request and reports the build and revision
([version route](../src/app/api/version/route.ts)); `og` answers a 308 to a pre-built picture and
draws nothing ([og route](../src/app/api/og/route.ts)). `requestOrigin.ts` resolves the absolute
URLs in the head to the origin that served the request
([requestOrigin.ts](../src/app/requestOrigin.ts)).

## The components (src/components/ui)

These are the React controls and page furniture. They are client components that receive values
and callbacks from `FractalExplorer`; the state stays in the page. `TopBar` carries Back and
Forward, Surprise me, Tour, Math, Help and Settings; `FractalSwitcher` moves between fractals and
their variants; `NearbyStrip` shows thumbnails of named places near the view; `MathCard` shows the
formula and a live probe of the point under the pointer; `SettingsDrawer` holds every control off
the canvas; `LookControl`, `PresetSelector`, `CustomPresetManager`, `CenterControls`,
`WanderControl`, `VersionFooter`, `HelpDialog` and the small form primitives complete the set
([TopBar.tsx](../src/components/ui/TopBar.tsx),
[FractalSwitcher.tsx](../src/components/ui/FractalSwitcher.tsx),
[NearbyStrip.tsx](../src/components/ui/NearbyStrip.tsx),
[MathCard.tsx](../src/components/ui/MathCard.tsx),
[SettingsDrawer.tsx](../src/components/ui/SettingsDrawer.tsx)). `BlankHint` offers the way back from
a picture with nothing in it; `JuliaMap` is the Mandelbrot set drawn small, where a pick sets the
Julia constant; `MathView` draws a formula as MathML; `OrbitPlot` plots an orbit, which the Math
card's Play walks one step at a time ([BlankHint.tsx](../src/components/ui/BlankHint.tsx),
[JuliaMap.tsx](../src/components/ui/JuliaMap.tsx), [MathView.tsx](../src/components/ui/MathView.tsx),
[OrbitPlot.tsx](../src/components/ui/OrbitPlot.tsx)). A thumbnail is drawn by the real
renderer on a small canvas of its own, through the same pixel pipeline as the main picture
([placeThumbnails.ts](../src/lib/placeThumbnails.ts)). `useIdleVisibility` is the page's one fade
clock, a React wrapper over the rules in `src/lib/idleFade.ts`; a control over the picture joins it
by carrying `data-chrome` ([useIdleVisibility.ts](../src/components/ui/useIdleVisibility.ts)).

## The rendering code (src/lib)

Each fractal is a module exporting a `FractalKind` — an id and an `iterations` function that
returns how many steps a point survived — and the registry `FRACTAL_TYPES` resolves an id and its
variant to one ([fractalTypes.ts](../src/lib/fractalTypes.ts),
[mandelbrot.ts](../src/lib/mandelbrot.ts)). `renderRgba.ts` is the pixel pipeline:
`countRgbaRows` turns a row of points into counts, `colourRgbaRows` turns counts into pixels
through `colorMapping.ts`, and `renderRgba` runs both over a whole picture
([renderRgba.ts](../src/lib/renderRgba.ts)). The renderer runs those steps a row at a time into a
canvas, drawing a cheap preview while a gesture is in flight and a full-resolution pass after it,
and keeps the finished render's counts so a recolour can repaint in another scheme without
iterating ([fractalRenderer.ts](../src/lib/fractalRenderer.ts),
[canvasNavigation.ts](../src/lib/canvasNavigation.ts),
[renderQuality.ts](../src/lib/renderQuality.ts)).

Around that core, `zoomPan.ts` turns gestures into bounds; `orbitTrap.ts` colours by the closest an
orbit comes to a point, a line or a circle ([orbitTrap.ts](../src/lib/orbitTrap.ts)); `viewLink.ts`
writes a view as a link and reads one back, and `viewLinkState.ts` fills a partial link from the
opening view ([viewLink.ts](../src/lib/viewLink.ts), [viewLinkState.ts](../src/lib/viewLinkState.ts));
`places.ts` and `presets.ts` hold named views ([places.ts](../src/lib/places.ts)); `fractalMath.ts`,
`mathProbe.ts` and `orbitPlot.ts` supply the Math card ([fractalMath.ts](../src/lib/fractalMath.ts));
`ogImage.ts` and `viewPreview.ts` choose the pre-built picture a shared link previews as
([ogImage.ts](../src/lib/ogImage.ts)). The same pipeline draws the committed previews:
`scripts/make-og-previews.mjs` calls `renderRgba` for each catalogue place, so a preview and the
page cannot drift apart ([make-og-previews.mjs](../scripts/make-og-previews.mjs)). The tests for
this logic sit in `src/lib/__tests__` and `src/__tests__` and run under Vitest in Node
([README.md](../README.md)).

## Features built from several modules

**Tour** moves the view through the catalogue's places, each for 8 s with a 1.5 s crossfade, and
one hop in six changes fractal ([tour.ts](../src/lib/tour.ts)). It starts by itself after 20 s with
nobody touching the page, and restarts after 15 s once one has played in the session
([tourMode.ts](../src/lib/tourMode.ts)). A walk of up to eight views can be shared as one link
([tourLink.ts](../src/lib/tourLink.ts)), and `tourPlaylist.ts` plays such a link one stop per dwell
before the ordinary tour carries on.

**Auto-wander** is the pill on the picture or the Settings checkbox
([wanderController.ts](../src/lib/wanderController.ts)). Its countdown, 5 s by default and 1 to 120 s
in Settings, runs only while the tab is visible and no render is in flight. When it ends with motion
allowed, the view flies: `flightPath.ts` picks key frames that zoom deeper along a heading, and each
landing hops to a catalogue place, or to the view it is on with a new Look when its fractal has no
other place, and flies on from there (`wanderVariety.ts`). With reduced motion, or after a flight
fails, the walk steps instead: a small drift from `wander.ts`, and every twelfth step a hop.

**PNG export** draws the view again on a canvas of its own and reports progress
([exportRun.ts](../src/lib/exportRun.ts)), with the config it draws built by
`exportConfig.ts`. `exportSize.ts` offers whole multiples of the screen size,
capped by a memory budget; `exportShape.ts` frames the view in a wallpaper shape without cropping
it; `download.ts` names the file after the fractal, its centre and its zoom.

## The tests (src/lib/__tests__, src/__tests__, tests)

The unit tier runs under Vitest in Node, with no browser, no canvas package and no network
([vitest.config.mts](../vitest.config.mts)); `make test` runs it, and `make gate` runs it
after the install, lint, typecheck, build and built-server smoke test, then the deploy check.
Its tests sit beside the logic in `src/lib/__tests__` and in `src/__tests__`. The second
directory holds the checks that have no in-process seam. Some `*-panel.test.ts` files read
component source text with `readFileSync`; others render the page with `renderPage`
([renderPage.tsx](../src/__tests__/support/renderPage.tsx)) under happy-dom. The `hygiene/`
scanner reads every tracked file for a home path, an email-shaped string or a blocked word
([tree.test.ts](../src/__tests__/hygiene/tree.test.ts)). A test file that needs a DOM opts in
on its first line with `// @vitest-environment happy-dom`; the default stays Node. A unit test
that takes longer than 2.5 s fails the run.

The integration tier is `tests/integration`, with a config that includes only that directory
([vitest.integration.config.mts](../vitest.integration.config.mts)). It calls a deployment that
is already up over HTTP, so it needs the network and a URL: `make integration INTEGRATION_URL=<url>`
runs it against staging or a container on port 8080, and `make integration-prod PROD_URL=<url>`
runs the same read-only checks against production
([deployed.test.ts](../tests/integration/deployed.test.ts)). It is deliberately not in
`make gate`, which calls no deployment
([CLAUDE.md](../CLAUDE.md)). The deploy program is checked by the gate too: `make gate` ends with
`make deploy-check`, which runs its Go tests and `go vet`, so running the gate needs Go and the
Forgejo Go registry ([deploy/README.md](../deploy/README.md)).

## The container image and deploy program (Dockerfile, deploy)

The app ships as a container built by the root `Dockerfile` ([Dockerfile](../Dockerfile)). Both
of its stages are on `node:22-alpine`: the builder installs the dependencies and runs
`npm run build`, and the runner copies the standalone server, the static files and `public`,
then starts `node server.js` as a non-root user. It reads the port from `$PORT`, defaulting to
8080, and answers `/api/health`; `GIT_SHA` is a build argument the `/api/version` route reads
back per request. No secret is baked into the image ([README.md](../README.md)).

The program that deploys that image is `deploy/`, a Pulumi program written in Go
([deploy/README.md](../deploy/README.md)). It reads a stack's `Spec` from `Pulumi.staging.yaml`
or `Pulumi.prod.yaml` and hands it to `appdeploy.Run` in the `gt.local/devops` library, which
validates it and creates the Cloud Run service ([main.go](../deploy/main.go)). The release flow
runs it, never the operator: at a release tag the `release` command from the runner image (the
devops repository's release program, not a copy in this tree) builds the image, applies its digest
to staging and promotes the same digest to production. `main_test.go` runs the program under
Pulumi's mock provider, so its test needs no credential and no network.

## The workflows (.forgejo/workflows)

The workflows are this repository's copies of the devops templates, pinned through
`deploy/go.mod` ([CLAUDE.md](../CLAUDE.md)); they run on Forgejo and hold no cloud credential.
[gate.yml](../.forgejo/workflows/gate.yml) is the landing gate: a push to a `land/**` branch
runs `make gate`. [post-land.yml](../.forgejo/workflows/post-land.yml) runs the same target on
`main` after a landing, so the town can read main as green or red.
[staging.yml](../.forgejo/workflows/staging.yml) follows `main`: it builds the commit main is
at, rolls staging onto that digest, and runs the integration tier against the service; a run
main has already moved past is skipped rather than reported as success.
[deploy.yml](../.forgejo/workflows/deploy.yml) runs at a protected `v*` tag the release bot
pushes on a commit whose staging run passed: it builds and pushes the image, rolls staging, then
promotes the same digest to production and checks it.
[images.yml](../.forgejo/workflows/images.yml) runs at the same `v*` tag and builds the app image
from `Dockerfile`, pushing it to the Forgejo registry as `bot-registry/fractals-nextjs/app:<tag>`;
it does not deploy anything. [teardown.yml](../.forgejo/workflows/teardown.yml) runs at a protected
`teardown-v*` tag and destroys the app's stacks. [up.yml](../.forgejo/workflows/up.yml) runs at
a protected `up-v<version>` tag and redeploys an image a release already built.
[health.yml](../.forgejo/workflows/health.yml) is the hourly read-only check that both
deployments are still serving.
