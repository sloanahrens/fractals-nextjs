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

## The pages (src/app)

`layout.tsx` is the root layout: it sets the font, the page frame and the default head, built by
`pageMetadata` ([layout.tsx](../src/app/layout.tsx), [pageMetadata.ts](../src/lib/pageMetadata.ts)).
`page.tsx` is the home page's server component: it reads the request's search parameters, gives
`generateMetadata` the view a shared query link names, and renders the explorer
([page.tsx](../src/app/page.tsx)). The client page is `FractalExplorer.tsx`, marked
`"use client"`: it owns every value a picture is made of — fractal, variant, centre, zoom, colour
scheme, iterations, orbit trap, open dialogs — and the effects that build the renderer, attach
navigation, redraw at preview or full quality, cycle colours, and fade the controls
([FractalExplorer.tsx](../src/app/FractalExplorer.tsx)).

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
[SettingsDrawer.tsx](../src/components/ui/SettingsDrawer.tsx)). A thumbnail is drawn by the real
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
