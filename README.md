# Next Fractals - Interactive Fractal Explorer

An interactive explorer for the Mandelbrot set and its relatives: the Julia
sets, the Burning Ship, the Perpendicular Ship, the Tricorn, the Multibrot sets,
the Newton fractal, the Celtic Mandelbrot set, the Magnet sets, the Phoenix sets,
the Nova fractal, the Sine set, the Cosine set, the Sine of z squared set and
the Sine plus z set. Zoom, pan and recolour a picture the browser draws itself,
read the mathematics behind it, and share a view or a whole walk as a link.

For how the app is put together — its pages, components, rendering code, tests, container image,
deploy program and release workflows — read [docs/architecture.md](docs/architecture.md).

![Next Fractals Preview](public/og-card-2.png)

- **Production** — https://fractals-nextjs-prod-robymk5mfq-uc.a.run.app, updated
  when the release bot tags a release (`v*`) on a commit whose staging run
  passed.
- **Staging** — https://fractals-nextjs-staging-robymk5mfq-uc.a.run.app,
  redeployed from `main` after every landing.

Built with Next.js (App Router), React, strict TypeScript, Tailwind and Vitest.

## Part of Gas Town

This repository is one part of Gas Town, the system that runs, lands and deploys it.

- [the whole system](https://github.com/sloanahrens/gastown/blob/main/docs/overview.md): start here.
- [gastown](https://github.com/sloanahrens/gastown): the orchestrator that runs the work and lands it.
- devops (private): the deploy system this app is released through.

## What it does

- **Explore** — the mouse wheel, a pinch, a drag and the arrow keys move the
  picture from the whole set to a deep zoom.
- **Fractals** — a switcher over the picture moves between them, and the ones
  with a setting offer their own chips: the Julia constant, the Multibrot power,
  the Newton polynomial, the Magnet type, the Phoenix constant.
- **Nearby, worth a look** — small pictures of named places near the view; one
  click, or Enter on a tile, flies there.
- **Surprise me, Tour and Auto-wander** — a random nearby place, a screensaver
  that hops from place to place, and a walk that flies from place to place by
  itself, at a speed you choose (with reduced motion it steps instead). A flight
  link replays the same path, as long as the app's path rules are unchanged.
- **Math card** — the rule, the setting and the view's numbers as native MathML,
  with a live probe of the point under the pointer and a plot of its orbit. The
  mathematics of every fractal is data in `src/lib/fractalMath.ts`.
- **Look** — an orbit trap colours each point by how close its orbit comes to a
  point, a line or a circle rather than by how long it took to escape
  (`src/lib/orbitTrap.ts`).
- **Colour** — a scheme per picture, with Reverse and Shift, and an optional
  Cycle colours that walks the palette round by itself.
- **Views** — the built-in presets and your own saved views, in `localStorage`.
- **Links** — the address bar follows the view, Copy link shares it, and Copy
  tour link shares the places you have just visited as a walk. A shared link
  previews as a pre-built picture of the nearest place, never a render
  (`src/lib/ogImage.ts`).
- **Download PNG** — the canvas, a larger whole multiple of it, or a wallpaper
  shape.
- **Screensaver feel** — every control over the picture (the top bar, the
  fractal tabs, the Math card, the Nearby strip, Look and Auto-wander) fades
  after 3 s without input, leaving only the fractal, and returns on any pointer
  move, press, key or touch. A dialog, the Look menu, an expanded Math card or
  keyboard focus on a control keeps them up; a tour hides them throughout.
- **Keys everywhere** — the pan, zoom and reset keys work from anywhere on the
  page, and reduced motion is honoured.

## Getting started

Node 22 or later (the `Dockerfile` and the landing gate image build on it), and npm.

```bash
npm ci        # or: make install
npm run dev   # or: make dev, which serves the app on http://localhost:3000
```

A fresh checkout or worktree needs no setup for `make lint`, `make typecheck`,
`make build`, `make test` and `make presubmit`: they run `npm ci` themselves when
`node_modules` is missing or older than `package-lock.json`.

## Commands

`make help` prints the full list; these are the ones to reach for.

```bash
make gate          # ci-install -> check -> build -> test: exactly what CI runs
make check         # lint + typecheck
make test          # the unit suite (`vitest run`), with no network
make build         # next build
make integration INTEGRATION_URL=<url> [EXPECT_SHA=<commit>]   # a deployment (STAGING_URL= also works)
make integration-prod PROD_URL=<url> [EXPECT_SHA=<commit>]      # the same read-only suite against prod
make flight-check FLIGHT_URL=<url>                              # a real browser flies the deployed page
make deploy-check  # the Go deploy program's tests and `go vet`
```

## Testing

`make test` is the unit suite: the pure logic in `src/lib`, the routes and the
source-text checks the panel tests make. It runs in Node with no browser, no
canvas package and no network. A test file that needs a DOM opts in on its first
line with `// @vitest-environment happy-dom`; the default stays Node.

The integration tier calls a deployment that is already up, over HTTP, so it
needs a URL (`INTEGRATION_URL`, or its older name `STAGING_URL`) and is not part
of `make gate`. `EXPECT_SHA=<commit>` makes the version check exact.
`make integration-prod` runs the same suite against production, refuses a URL
that names staging, and only sends GET and HEAD
(`tests/integration/deployed.test.ts`).

The browser flight check (`make flight-check FLIGHT_URL=<url>`) opens a
deployment in the system Chromium and flies Auto-wander, judging what it saw
with `src/lib/flightCheck.ts`. It is not part of `make gate`, because no gate
job has a browser.

## Docker

```bash
make docker-build   # docker build --platform linux/amd64 -f Dockerfile .
make docker-run     # run the image on 8080
make test-docker    # npm ci, build, lint and typecheck in a node:22-alpine container
```

## Deployment

Nothing here holds a cloud credential, and nothing here updates production.
Landings, staging, releases and teardown run as workflows in
`.forgejo/workflows/`. The release bot, a program in the devops system, pushes
the protected `v*` tag on a commit whose staging run passed, and that tag moves
production. [docs/architecture.md](docs/architecture.md) covers the
container contract (root `Dockerfile`, `$PORT` 8080, `/api/health`, no baked
secrets), the workflows and the deploy program in `deploy/`.

Forking this app? [docs/forking.md](docs/forking.md) lists the values a fork
supplies in `deploy/params.json` and the file each one reaches.

## Layout

[docs/architecture.md](docs/architecture.md) describes the source, the tests and
the deploy program; `CLAUDE.md` carries the guidance for working here. Static
assets are in `public/`, with one pre-built preview per catalogue place under
`public/og/` (`npm run make-og-previews`), and the design notes are in
`docs/design/`.

## Contributing

Changes land through the landing gate on a `land/**` branch, not through a pull
request.

## Licence

The MIT licence in [`LICENSE`](LICENSE) covers the code in this repository,
including the workflows copied from the devops repository to the extent its
holder line covers them, but not the site's own text and images; the
third-party material listed in [`NOTICE`](NOTICE) keeps its own terms.
