// @vitest-environment happy-dom
/**
 * Auto-wander's steps as the page behaves: the walk switched on from Settings,
 * three drifts that move the view and keep the fractal and the Look, a fourth
 * step that changes one of them and rewrites the history entry it is on, and a
 * drift that settles on a blank picture, replaced at once by a hop.
 *
 * The page is rendered through `renderPage` on fake timers and no source file
 * is read. The source-reading assertions this replaces had no user-visible
 * behaviour (the step handler's statement order and its place against the
 * settled-picture effect, the default of the hop's replace flag, the walk's and
 * the tour's separate refs, the detector's call shape, the crossfade and the
 * no-jump checks), so they were dropped and named on bead fr-ktx7.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canvasIsBlank } from "../lib/blankView";
import { renderPage, settlePage } from "./support/renderPage";

// The harness canvas reads as blank, so the walk's pictures are called not
// blank unless a test says otherwise. Only the detector is replaced.
vi.mock(import("../lib/blankView"), async (importOriginal) => ({
  ...(await importOriginal()),
  canvasIsBlank: vi.fn(() => false),
}));

beforeEach(() => {
  vi.useFakeTimers();
  // The walk seeds its random numbers from the clock, so a fixed time fixes
  // which place each hop lands on.
  vi.setSystemTime(new Date("2026-12-25T00:00:00Z"));
  vi.mocked(canvasIsBlank).mockReturnValue(false);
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

/** Render the page settled, switch Auto-wander on from Settings and close it. */
async function startWalk(): Promise<void> {
  renderPage();
  await settlePage();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));

  const dialog = screen.getByRole("dialog", { name: "Settings" });
  const heading = within(dialog).getByRole("heading", { name: "Auto-wander" });
  const card = heading.parentElement as HTMLElement;
  fireEvent.click(within(card).getByRole("checkbox", { name: "Auto-wander" }));

  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await settlePage();
}

let pointerX = 0;

/**
 * One step of the walk: the five seconds to it on the fake clock, then the page
 * settles. A visitor's pointer moves first, so the tour's idle start (twenty
 * seconds with no input) never takes the page at the walk's fourth step; the
 * walk moves the view without input and does not reset that wait.
 */
async function stepOnce(): Promise<void> {
  pointerX += 1;
  window.dispatchEvent(new PointerEvent("pointermove", { clientX: pointerX }));
  await act(() => vi.advanceTimersByTimeAsync(5_000));
  await settlePage();
}

describe("the walk's steps", () => {
  it("moves the view on the first three steps, keeping the fractal and Look; the fourth changes one of them", async () => {
    await startWalk();
    const start = kindNow();

    for (const drift of [1, 2, 3]) {
      const before = viewNow();
      await stepOnce();
      expect(viewNow(), `drift ${drift}`).not.toBe(before);
      expect(kindNow(), `drift ${drift}`).toBe(start);
    }

    await stepOnce();
    expect(kindNow()).not.toBe(start);
  });

  it("rewrites the history entry it is on when it hops, adding none", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    await startWalk();
    for (let drift = 0; drift < 3; drift++) await stepOnce();
    push.mockClear();
    replace.mockClear();

    const before = kindNow();
    await stepOnce();

    expect(kindNow()).not.toBe(before);
    expect(push).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalled();
    expect(replace.mock.lastCall?.[2]).toBe(window.location.hash);
  });

  it("hops at once when a drift settles on a blank picture, before the next countdown", async () => {
    vi.mocked(canvasIsBlank).mockReturnValue(true);
    await startWalk();
    const start = kindNow();

    // The first countdown is a drift, so a change here is the blank landing's hop.
    await stepOnce();
    expect(kindNow()).not.toBe(start);
  });
});
