// @vitest-environment happy-dom
/**
 * The palette settings on the surfaces that draw with them: the PNG export, the
 * Nearby strip, the Math card and the point the probe reads.
 *
 * Opening a link, the Reverse repaint and Reset View are covered by
 * palette-view-page.test.ts, so their assertions are not repeated here. Each
 * test opens the page from a link that carries the palette and renders it once,
 * so a test does one render and no more. The export is read from the config its
 * renderer was given, since renderPage stubs the pixel drawing. The strip, the
 * card and the probe are each mocked with the original kept, so the page hands
 * them what it hands them and the real component or rule still runs.
 */
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MathCard } from "../components/ui/MathCard";
import { NearbyStrip } from "../components/ui/NearbyStrip";
import { FractalRenderer } from "../lib/fractalRenderer";
import { colourCss, probeAtPointer } from "../lib/mathProbe";
import { renderPage, settlePage } from "./support/renderPage";

vi.mock("../components/ui/MathCard", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../components/ui/MathCard")>();
  return { ...actual, MathCard: vi.fn(actual.MathCard) };
});

vi.mock("../components/ui/NearbyStrip", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../components/ui/NearbyStrip")>();
  return { ...actual, NearbyStrip: vi.fn(actual.NearbyStrip) };
});

vi.mock("../lib/mathProbe", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/mathProbe")>();
  return { ...actual, probeAtPointer: vi.fn(actual.probeAtPointer) };
});

const PALETTE = { reverse: true, shift: 0.25 };
const LINK_WITH_PALETTE = "#v=1&r=1&o=0.25";

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(MathCard).mockClear();
  vi.mocked(NearbyStrip).mockClear();
  vi.mocked(probeAtPointer).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Open the page from a link that carries Reverse and a Shift of 25%, and render it once. */
async function openWithPalette(): Promise<void> {
  window.location.hash = LINK_WITH_PALETTE;
  renderPage();
  await settlePage();
}

describe("the palette settings on the surfaces that draw with them", () => {
  it("gives the Nearby strip the palette its tiles are drawn in", async () => {
    await openWithPalette();

    const strip = vi.mocked(NearbyStrip).mock.lastCall?.[0];
    expect(strip?.colorOptions).toMatchObject(PALETTE);
  });

  it("gives the Math card the palette its plot is drawn in", async () => {
    await openWithPalette();

    const card = vi.mocked(MathCard).mock.lastCall?.[0];
    expect(card?.colorOptions).toMatchObject(PALETTE);
  });

  it("reads the point under the pointer in the palette, and shows the colour", async () => {
    await openWithPalette();
    fireEvent.click(within(screen.getByLabelText(/^Math:/)).getByText("More"));
    await settlePage();

    const canvas = document.querySelector(
      'canvas[role="img"]',
    ) as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        toJSON: () => ({}),
      }) as DOMRect;
    fireEvent.pointerMove(canvas, { clientX: 400, clientY: 300 });
    await settlePage();

    // probeAtPointer takes (kind, x, y, rect, width, height, bounds,
    // maxIterations, scheme, options, trap): the palette is the tenth argument.
    expect(vi.mocked(probeAtPointer).mock.lastCall?.[9]).toMatchObject(PALETTE);

    // The swatch shows the colour the probe returned, not just that one is drawn.
    const probe = vi.mocked(probeAtPointer).mock.results.at(-1)?.value;
    expect(probe).toBeDefined();
    expect(
      document
        .querySelector("[data-probe-colour]")
        ?.getAttribute("data-probe-colour"),
    ).toBe(colourCss(probe.colour));
  });

  it("draws a PNG export with Reverse and Shift on screen", async () => {
    await openWithPalette();
    fireEvent.click(screen.getByText("Settings", { selector: "button" }));
    await settlePage();
    const drawer = screen.getByLabelText("Settings");

    // Screen size saves the canvas on screen as it is and draws nothing, so
    // the export is a larger multiple, which draws a canvas of its own. The
    // width === 3200 filter picks out the export among the page's renders.
    fireEvent.change(within(drawer).getByLabelText("Export size"), {
      target: { value: "4" },
    });
    const renderFractal = vi.spyOn(FractalRenderer.prototype, "renderFractal");

    fireEvent.click(
      within(drawer).getByText("Download PNG", { selector: "button" }),
    );
    await settlePage();

    // The page draws its picture and thumbnails too, so the export is the one
    // render at 4x, and it is given the palette the canvas was drawn in.
    const exports = renderFractal.mock.calls.filter(
      ([config]) => config.width === 3200,
    );
    expect(exports).toHaveLength(1);
    const [config] = exports[0] ?? [];
    expect(config).toMatchObject({ width: 3200, height: 2400 });
    expect(config?.colorOptions).toEqual(PALETTE);
  });
});
