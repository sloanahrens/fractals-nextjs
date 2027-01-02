// @vitest-environment happy-dom
/**
 * Auto-wander's steps as the page behaves: the walk switched on via the
 * Settings checkbox, drifts that move the view and keep the fractal and the
 * Look, a twelfth step that changes one of them and rewrites the history entry
 * it is on, and a drift that settles on a blank picture, replaced at once by a
 * hop. The eleven-drift rhythm is proven on the rule in
 * `wanderControllerHops.test.ts`; the page test takes two drifts.
 *
 * Every test sets a one-second step before switching the walk on, so each
 * countdown is one render, and twelve steps finish inside the tour's 20 s idle
 * start. The Settings drawer is never opened: SettingsDrawer keeps its controls
 * mounted while it is closed, so the step field and the Auto-wander checkbox
 * are used where they stand.
 *
 * The page is rendered through `renderPage` on fake timers and no source file
 * is read. The source-reading assertions this replaces had no user-visible
 * behaviour (the step handler's statement order and its place against the
 * settled-picture effect, the default of the hop's replace flag, the walk's and
 * the tour's separate refs, the detector's call shape, the crossfade and the
 * no-jump checks), so they were dropped.
 */
import { act, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canvasIsBlank } from "../lib/blankView";
import { renderPage, settlePage } from "./support/renderPage";

// The harness canvas reads as blank, so the walk's pictures are called not
// blank unless a test says otherwise. Only the detector is replaced.
vi.mock(import("../lib/blankView"), async (importOriginal) => ({
  ...(await importOriginal()),
  canvasIsBlank: vi.fn(() => false),
}));

// The walk uses neither the Math card nor the Nearby strip, so both render
// nothing instead of re-rendering on every step.
vi.mock("../components/ui/MathCard", () => ({ MathCard: () => null }));
vi.mock("../components/ui/NearbyStrip", () => ({ NearbyStrip: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
  // The walk seeds its random numbers from the clock, so a fixed time fixes
  // which place each hop lands on.
  vi.setSystemTime(new Date("2026-12-25T00:00:00Z"));
  vi.mocked(canvasIsBlank).mockReturnValue(false);
  // These tests walk by steps, which is reduced motion: motion allowed flies.
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The view link the page has written into the address bar. */
function link(): URLSearchParams {
  return new URLSearchParams(window.location.hash.slice(1));
}

/** Where the view is: its centre and zoom. */
function viewNow(): string {
  const fields = link();
  return [fields.get("x"), fields.get("y"), fields.get("z")].join("|");
}

/** What is on screen: the fractal, its variant and its Look. */
function kindNow(): string {
  const fields = link();
  return [fields.get("f"), fields.get("k"), fields.get("m")].join("|");
}

/** A labelled control inside the closed Settings drawer, found by its label. */
function drawerControl(name: string): HTMLInputElement {
  const dialog = document.querySelector(
    'dialog[aria-labelledby="settings-drawer-title"]',
  );
  const label = Array.from(dialog?.querySelectorAll("label") ?? []).find(
    (candidate) => candidate.textContent === name,
  );
  const id = label?.getAttribute("for");
  const control = id ? document.getElementById(id) : null;
  if (!(control instanceof HTMLInputElement)) {
    throw new Error(`the ${name} control is missing`);
  }
  return control;
}

/** Render the page settled, set a one-second step and switch Auto-wander on. */
async function startWalk(): Promise<void> {
  renderPage();
  await settlePage();
  fireEvent.change(drawerControl("Seconds between steps"), {
    target: { value: "1" },
  });
  fireEvent.click(drawerControl("Auto-wander"));
}

/** Advance the fake clock one second so the walk takes one step. */
async function stepOnce(): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(1_000));
}

describe("the walk's steps", () => {
  it("moves the view on a drift, keeping the fractal and Look", async () => {
    await startWalk();
    const start = kindNow();

    for (let drift = 1; drift <= 2; drift += 1) {
      const before = viewNow();
      await stepOnce();
      expect(viewNow(), `drift ${drift}`).not.toBe(before);
      expect(kindNow(), `drift ${drift}`).toBe(start);
    }
  });

  it("rewrites the history entry it is on when it hops, adding none", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    await startWalk();
    // Eleven drifts first, so the step below is the twelfth: the hop.
    await act(() => vi.advanceTimersByTimeAsync(11_000));
    push.mockClear();
    replace.mockClear();

    const before = kindNow();
    await stepOnce();
    await settlePage();

    expect(kindNow()).not.toBe(before);
    expect(push).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalled();
    expect(replace.mock.lastCall?.[2]).toBe(window.location.hash);
  });

  it("hops at once when a drift settles on a blank picture, before the next countdown", async () => {
    vi.mocked(canvasIsBlank).mockReturnValue(true);
    await startWalk();
    const start = kindNow();
    const before = viewNow();
    vi.mocked(canvasIsBlank).mockClear();

    // The first countdown is a drift. Its settled picture is judged inside this
    // one second, and the hop that replaces it is the walk's first hop: a fresh
    // bag never opens with the pair on screen, so the kind must change.
    await stepOnce();
    expect(canvasIsBlank).toHaveBeenCalled();
    expect(viewNow()).not.toBe(before);
    await settlePage();
    expect(kindNow()).not.toBe(start);
  });
});
