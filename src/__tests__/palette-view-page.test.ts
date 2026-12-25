// @vitest-environment happy-dom
/**
 * Reverse and Shift on the page: a link opens with both and draws its view
 * with them; ticking Reverse repaints; Reset View puts both back.
 */
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FractalRenderer } from "../lib/fractalRenderer";
import { DEFAULT_VIEW_LINK_UPDATES } from "../lib/viewLinkState";
import { renderPage, settlePage } from "./support/renderPage";

type Render = Parameters<FractalRenderer["renderFractal"]>;
const LINK_WITH_PALETTE = "#v=1&r=1&o=0.25";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The renders that drew the picture itself, not the smaller previews. */
function pictureRenders(calls: Render[]): Render[] {
  return calls.filter(
    ([config]) =>
      config.width === DEFAULT_VIEW_LINK_UPDATES.canvasWidth &&
      config.height === DEFAULT_VIEW_LINK_UPDATES.canvasHeight,
  );
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

function checkbox(name: string): HTMLInputElement {
  return screen.getByRole("checkbox", { name }) as HTMLInputElement;
}

function shiftSlider(): HTMLInputElement {
  return screen.getByRole("slider", { name: "Shift" }) as HTMLInputElement;
}

function shiftReadout(): string | null | undefined {
  return shiftSlider().previousElementSibling?.querySelector("span")?.textContent;
}

describe("the palette settings in a link", () => {
  it("opens with Reverse checked, the Shift shown and the linked view rendered with both", async () => {
    window.location.hash = LINK_WITH_PALETTE;
    renderPage();
    await settlePage();

    const renderFractal = vi.spyOn(FractalRenderer.prototype, "renderFractal");
    fireEvent.click(button("Settings"));

    expect(checkbox("Reverse").checked).toBe(true);
    expect(shiftSlider().value).toBe("25");
    expect(shiftReadout()).toBe("25%");

    // The mount effect applies the link after the opening draw started, so the
    // link's own picture is the picture render the page starts last.
    const drawn = pictureRenders(renderFractal.mock.calls);
    expect(drawn.at(-1)?.[0].colorOptions).toEqual({
      reverse: true,
      shift: 0.25,
    });
  });
});

describe("changing the palette settings on the page", () => {
  it("repaints when Reverse is ticked and names it in the address bar", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(button("Settings"));

    const recolour = vi
      .spyOn(FractalRenderer.prototype, "recolour")
      .mockReturnValue(true);
    recolour.mockClear();

    fireEvent.click(checkbox("Reverse"));
    await settlePage();

    expect(recolour).toHaveBeenCalledTimes(1);
    expect(recolour.mock.calls[0][2]).toEqual({ reverse: true, shift: 0 });
    expect(window.location.hash).toMatch(/[#&]r=1(&|$)/);
  });

  it("puts both settings back when Reset View is clicked", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(button("Settings"));

    fireEvent.click(checkbox("Reverse"));
    fireEvent.change(shiftSlider(), { target: { value: "25" } });
    await settlePage();
    expect(checkbox("Reverse").checked).toBe(true);
    expect(shiftSlider().value).toBe("25");

    fireEvent.click(button("Reset View"));
    await settlePage();

    expect(checkbox("Reverse").checked).toBe(false);
    expect(shiftSlider().value).toBe("0");
    expect(shiftReadout()).toBe("0%");
    expect(window.location.hash).not.toMatch(/[#&]r=1(&|$)/);
    expect(window.location.hash).not.toMatch(/[#&]o=/);
  });
});
