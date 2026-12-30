// @vitest-environment happy-dom
// Auto-wander flying on the page, with the flight hook mocked.
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlightSettings, UseFlightOptions } from "../components/ui/useFlight";
import { FractalRenderer } from "../lib/fractalRenderer";
import type { WanderView } from "../lib/wander";
import { viewLinkUpdatesFrom } from "../lib/viewLinkState";
import { renderPage, settlePage } from "./support/renderPage";

const flightMock = vi.hoisted(() => {
  const handle = { start: vi.fn(), stop: vi.fn() };
  return { handle, useFlight: vi.fn(() => handle) };
});
vi.mock("../components/ui/useFlight", () => ({ useFlight: flightMock.useFlight }));

function setReducedMotion(reduced: boolean): void {
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: reduced,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as MediaQueryList);
}
const options = () => (flightMock.useFlight.mock.calls.at(-1) as unknown as [UseFlightOptions])[0];
const pictureKey = () =>
  ["f", "k", "m"].map((key) => new URLSearchParams(window.location.hash.slice(1)).get(key)).join("|");
const overlay = () => document.querySelectorAll('canvas[aria-hidden="true"]')[0] as HTMLCanvasElement;
async function turnWalkOn(): Promise<void> {
  renderPage();
  await settlePage();
  fireEvent.click(screen.getByRole("button", { name: "Auto-wander" }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  flightMock.useFlight.mockImplementation(() => flightMock.handle);
  flightMock.handle.start.mockImplementation(() => Promise.resolve());
  flightMock.handle.stop.mockReturnValue(null);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the flight", () => {
  it("starts from the current view and leaves the address bar alone", async () => {
    setReducedMotion(false);
    renderPage();
    await settlePage();
    const hash = window.location.hash;
    const start = viewLinkUpdatesFrom(hash);
    fireEvent.click(screen.getByRole("button", { name: "Auto-wander" }));

    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
    const settings = flightMock.handle.start.mock.calls[0][0] as FlightSettings;
    expect(settings.type).toBe(start.fractalType);
    expect(settings.scheme).toBe(start.colorScheme);
    expect(settings.view).toEqual({ centerX: start.centerX, centerY: start.centerY, zoom: start.zoomLevel });
    expect(overlay().style.opacity).toBe("1");
    // The page's own canvas is 800 x 600; the strip's thumbnails are 64 x 48.
    const pageDraws = () =>
      vi.mocked(FractalRenderer.prototype.renderFractal).mock.calls.filter(([config]) => config.width === 800).length;
    const drawn = pageDraws();

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe(hash);
    expect(pageDraws()).toBe(drawn);
  });

  it("pauses on a wheel and puts the last key view in the address bar", async () => {
    setReducedMotion(false);
    const last: WanderView = { centerX: -0.25, centerY: 0.125, zoom: 4 };
    flightMock.handle.stop.mockReturnValue(last);
    await turnWalkOn();

    fireEvent.wheel(window, { deltaY: -100 });
    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
    await settlePage();
    const written = viewLinkUpdatesFrom(window.location.hash);
    expect(written.centerX).toBeCloseTo(last.centerX);
    expect(written.centerY).toBeCloseTo(last.centerY);
    expect(written.zoomLevel).toBeCloseTo(last.zoom);
    expect(overlay().style.opacity).toBe("0");

    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    expect((flightMock.handle.start.mock.calls[1][0] as FlightSettings).view).toEqual(last);
  });

  it("hops to another fractal or Look when a flight ends and flies on", async () => {
    setReducedMotion(false);
    await turnWalkOn();
    const before = pictureKey();
    await act(async () => options().onDone({ centerX: 0.125, centerY: -0.25, zoom: 3 }));
    await settlePage();

    expect(pictureKey()).not.toBe(before);
    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    const written = viewLinkUpdatesFrom(window.location.hash);
    const settings = flightMock.handle.start.mock.calls[1][0] as FlightSettings;
    expect([settings.type, settings.scheme, settings.trap ?? null]).toEqual([written.fractalType, written.colorScheme, written.trap]);
    expect(settings.view.centerX).toBeCloseTo(written.centerX);
    expect(settings.view.centerY).toBeCloseTo(written.centerY);
    expect(settings.view.zoom).toBeCloseTo(written.zoomLevel);
  });

  it("pauses when the tab is hidden", async () => {
    setReducedMotion(false);
    const last: WanderView = { centerX: -0.25, centerY: 0.125, zoom: 4 };
    flightMock.handle.stop.mockReturnValue(last);
    await turnWalkOn();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    hidden.mockRestore();
    await settlePage();

    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
    expect(viewLinkUpdatesFrom(window.location.hash).zoomLevel).toBeCloseTo(last.zoom);
  });

  it("steps as before under reduced motion", async () => {
    setReducedMotion(true);
    renderPage();
    await settlePage();
    fireEvent.change(screen.getByLabelText("Seconds between steps"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Auto-wander" }));
    expect(flightMock.handle.start).not.toHaveBeenCalled();
    const before = window.location.hash;
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await settlePage();
    expect(window.location.hash).not.toBe(before);
  });

  it("steps as before after the flight errors", async () => {
    setReducedMotion(false);
    renderPage();
    await settlePage();
    fireEvent.change(screen.getByLabelText("Seconds between steps"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Auto-wander" }));
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
    await act(async () => options().onError(new Error("no worker")));
    const before = window.location.hash;
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await settlePage();
    expect(window.location.hash).not.toBe(before);
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
  });
});
