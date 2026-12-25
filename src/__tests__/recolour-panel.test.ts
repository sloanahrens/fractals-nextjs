// @vitest-environment happy-dom
/**
 * The repaint path as the page behaves: a change of colour scheme on a drawn
 * view is painted from the counts the renderer kept, and a change of view or
 * of the iteration count is a full render. It renders the page through
 * `renderPage` and reads no source file; the renderer's own recolouring is
 * tested with the renderer.
 */
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FractalRenderer } from "../lib/fractalRenderer";
import { DEFAULT_VIEW_LINK_UPDATES } from "../lib/viewLinkState";
import { renderPage, settlePage } from "./support/renderPage";

type Render = Parameters<FractalRenderer["renderFractal"]>;

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * The renders that drew the picture itself. The Nearby tiles and the Math plot
 * draw smaller pictures through the same method, so a count of every call would
 * count them too.
 */
function pictureRenders(calls: Render[]): Render[] {
  return calls.filter(
    ([config]) =>
      config.width === DEFAULT_VIEW_LINK_UPDATES.canvasWidth &&
      config.height === DEFAULT_VIEW_LINK_UPDATES.canvasHeight,
  );
}

/**
 * Render the page settled on its opening view and open Settings. The render and
 * recolour spies count from zero, so a test sees only what its own action
 * starts. `answer` is what the renderer says to a repaint request.
 */
async function drawnPage(answer: boolean) {
  renderPage();
  await settlePage();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));

  const renderFractal = vi.spyOn(FractalRenderer.prototype, "renderFractal");
  const recolour = vi
    .spyOn(FractalRenderer.prototype, "recolour")
    .mockReturnValue(answer);
  renderFractal.mockClear();
  recolour.mockClear();

  return { renderFractal, recolour };
}

function choose(label: string, value: string): void {
  fireEvent.change(screen.getByRole("combobox", { name: label }), {
    target: { value },
  });
}

describe("a colour change on a drawn view", () => {
  it("repaints from the kept counts and starts no full render", async () => {
    const { renderFractal, recolour } = await drawnPage(true);

    choose("Color Scheme", "fire");
    await settlePage();

    expect(recolour).toHaveBeenCalledTimes(1);
    expect(recolour.mock.calls[0][0]).toBe("fire");
    expect(pictureRenders(renderFractal.mock.calls)).toHaveLength(0);
  });

  it("names the new scheme in the address bar", async () => {
    await drawnPage(true);

    choose("Color Scheme", "fire");
    await settlePage();

    expect(window.location.hash).toMatch(/[#&]s=fire(&|$)/);
  });

  it("draws a full render when the renderer answers false", async () => {
    const { renderFractal, recolour } = await drawnPage(false);

    choose("Color Scheme", "fire");
    await settlePage();

    const drawn = pictureRenders(renderFractal.mock.calls);

    expect(recolour).toHaveBeenCalledTimes(1);
    expect(drawn).toHaveLength(1);
    expect(drawn[0][0].colorScheme).toBe("fire");
    expect(window.location.hash).toMatch(/[#&]s=fire(&|$)/);
  });
});

describe("a change that moves the picture", () => {
  it("renders in full, and does not repaint, when the view changes", async () => {
    const { renderFractal, recolour } = await drawnPage(true);
    const before = window.location.hash;

    fireEvent.click(screen.getByRole("button", { name: "Zoom In" }));
    await settlePage();

    expect(window.location.hash).not.toBe(before);
    expect(pictureRenders(renderFractal.mock.calls)).toHaveLength(1);
    expect(recolour).not.toHaveBeenCalled();
  });

  it("renders in full, and does not repaint, when the iteration count changes", async () => {
    const { renderFractal, recolour } = await drawnPage(true);

    // Auto iterations holds the count, so the slider only moves once it is off.
    fireEvent.click(screen.getByRole("checkbox", { name: "Auto iterations" }));
    await settlePage();
    renderFractal.mockClear();
    recolour.mockClear();

    fireEvent.change(screen.getByLabelText("Maximum Iterations"), {
      target: { value: "200" },
    });
    await settlePage();

    const drawn = pictureRenders(renderFractal.mock.calls);

    expect(drawn).toHaveLength(1);
    expect(drawn[0][0].maxIterations).toBe(200);
    expect(recolour).not.toHaveBeenCalled();
  });
});
