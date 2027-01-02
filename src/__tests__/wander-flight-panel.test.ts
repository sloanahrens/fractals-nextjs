// @vitest-environment happy-dom
// Auto-wander flying on the page, with the flight hook mocked.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlightSettings, UseFlightOptions } from "../components/ui/useFlight";
import { FractalRenderer } from "../lib/fractalRenderer";
import { HELP_SECTIONS } from "../lib/helpEntries";
import type { WanderView } from "../lib/wander";
import { decodeView } from "../lib/viewLink";
import { viewLinkUpdatesFrom } from "../lib/viewLinkState";
import { renderPage, settlePage } from "./support/renderPage";

const flightMock = vi.hoisted(() => {
  const handle = { start: vi.fn(), stop: vi.fn() };
  return { handle, useFlight: vi.fn(() => handle) };
});
vi.mock("../components/ui/useFlight", () => ({ useFlight: flightMock.useFlight }));

const LAST: WanderView = { centerX: -0.25, centerY: 0.125, zoom: 4 };
const setReducedMotion = (matches: boolean) =>
  vi.spyOn(window, "matchMedia").mockReturnValue({ matches, addEventListener: () => {}, removeEventListener: () => {} } as unknown as MediaQueryList);
function motionQuery(matches: boolean) {
  const listeners: Array<() => void> = [];
  vi.spyOn(window, "matchMedia").mockImplementation(() => ({
    get matches() { return matches; },
    addEventListener: (_: string, listener: () => void) => { listeners.push(listener); },
    removeEventListener: () => {},
  }) as unknown as MediaQueryList);
  return (next: boolean) => { matches = next; listeners.forEach((listener) => listener()); };
}
const options = () => (flightMock.useFlight.mock.calls.at(-1) as unknown as [UseFlightOptions])[0];
const pictureKey = () =>
  ["f", "k", "m"].map((key) => new URLSearchParams(window.location.hash.slice(1)).get(key)).join("|");
const overlay = () => document.querySelectorAll('canvas[aria-hidden="true"]')[0] as HTMLCanvasElement;
// The page's own picture is the canvas with a role; the flight's frame and the strip's thumbnails are not.
const picture = () => document.querySelector('canvas[role="img"]') as HTMLCanvasElement;
const autoWander = () => screen.getByRole("button", { name: "Auto-wander" });
const address = () => viewLinkUpdatesFrom(window.location.hash);
async function turnWalkOn(): Promise<void> {
  renderPage();
  await settlePage();
  fireEvent.click(autoWander());
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  setReducedMotion(false);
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
    renderPage();
    await settlePage();
    const hash = window.location.hash;
    const start = viewLinkUpdatesFrom(hash);
    fireEvent.click(autoWander());

    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
    const settings = flightMock.handle.start.mock.calls[0][0] as FlightSettings;
    expect(settings.type).toBe(start.fractalType);
    expect(settings.scheme).toBe(start.colorScheme);
    expect(settings.view).toEqual({ centerX: start.centerX, centerY: start.centerY, zoom: start.zoomLevel });
    expect(overlay().style.opacity).toBe("1");
    const pageDraws = () => vi.mocked(FractalRenderer.prototype.renderFractal).mock.calls
      .filter(([config]) => config.width === picture().width).length;
    const drawn = pageDraws();

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe(hash);
    expect(pageDraws()).toBe(drawn);
  });

  it("pauses on a wheel and puts the last key view in the address bar", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();

    fireEvent.wheel(window, { deltaY: -100 });
    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
    await settlePage();
    expect(address().centerX).toBeCloseTo(LAST.centerX);
    expect(address().centerY).toBeCloseTo(LAST.centerY);
    expect(address().zoomLevel).toBeCloseTo(LAST.zoom);
    expect(overlay().style.opacity).toBe("0");

    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    expect((flightMock.handle.start.mock.calls[1][0] as FlightSettings).view).toEqual(LAST);
  });

  it("zooms in from the last key view when a wheel turns on the picture", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();
    // 400, 300 is the centre of the 800 x 600 picture. happy-dom drops clientX from a WheelEvent's init.
    vi.spyOn(picture(), "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 800, height: 600 } as DOMRect);
    const wheel = new WheelEvent("wheel", { deltaY: -100, cancelable: true });
    Object.defineProperties(wheel, { clientX: { value: 400 }, clientY: { value: 300 } });

    await act(async () => { picture().dispatchEvent(wheel); });
    await settlePage();
    expect(address().zoomLevel).toBeGreaterThan(LAST.zoom);
    expect(address().centerX).toBeCloseTo(LAST.centerX);
    expect(address().centerY).toBeCloseTo(LAST.centerY);
  });

  it("moves from the last key view when an arrow key turns on the picture", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();

    fireEvent.keyDown(picture(), { key: "ArrowRight" });
    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
    await settlePage();
    expect(address().centerX).toBeGreaterThan(LAST.centerX);
    expect(address().zoomLevel).toBeCloseTo(LAST.zoom);
  });

  it.each([
    ["a keypress", () => fireEvent.keyDown(picture(), { key: "ArrowLeft" })],
    ["a button click on Help", () => fireEvent.click(screen.getByRole("button", { name: "Help" }))],
    ["a tour starting", () => fireEvent.click(screen.getByRole("button", { name: "Tour" }))],
  ])("pauses on %s", async (_, input) => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();

    input();
    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
  });

  it("keeps flying on a pointer move", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();

    fireEvent.pointerMove(window, { clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 40, clientY: 25 });
    await settlePage();

    expect(flightMock.handle.stop).not.toHaveBeenCalled();
    expect(overlay().style.opacity).toBe("1");
  });

  it.each([
    ["a pointerdown", () => fireEvent.pointerDown(window, { clientX: 10, clientY: 10 })],
    ["a wheel", () => fireEvent.wheel(window, { deltaY: -100 })],
    ["a key", () => fireEvent.keyDown(picture(), { key: "ArrowRight" })],
    ["a touch start", () => fireEvent.touchStart(window)],
  ])("pauses on %s", async (_, input) => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();

    input();

    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
  });

  it("shows no Math probe on a move during a flight, and probes again after a pause", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    renderPage();
    await settlePage();
    fireEvent.click(within(screen.getByLabelText(/^Math:/)).getByText("More"));
    await settlePage();
    fireEvent.click(autoWander());
    vi.spyOn(picture(), "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600,
      width: 800, height: 600, toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerMove(picture(), { clientX: 400, clientY: 300 });
    await settlePage();
    expect(document.querySelector("[data-probe-colour]")).toBeNull();

    fireEvent.keyDown(picture(), { key: "ArrowRight" });
    await settlePage();
    fireEvent.pointerMove(picture(), { clientX: 420, clientY: 310 });
    await settlePage();
    expect(document.querySelector("[data-probe-colour]")).not.toBeNull();
  });

  it("pauses when the tab is hidden, and starts no new flight while it stays hidden", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await settlePage();

    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
    expect(address().zoomLevel).toBeCloseTo(LAST.zoom);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
  });

  it("hops to another fractal or Look when a flight ends and flies on", async () => {
    await turnWalkOn();
    const before = pictureKey();
    await act(async () => options().onDone({ centerX: 0.125, centerY: -0.25, zoom: 3 }));
    await settlePage();

    expect(pictureKey()).not.toBe(before);
    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    const written = address();
    const settings = flightMock.handle.start.mock.calls[1][0] as FlightSettings;
    expect([settings.type, settings.scheme, settings.trap ?? null]).toEqual([written.fractalType, written.colorScheme, written.trap]);
    expect(settings.view.centerX).toBeCloseTo(written.centerX);
    expect(settings.view.centerY).toBeCloseTo(written.centerY);
    expect(settings.view.zoom).toBeCloseTo(written.zoomLevel);
  });

  it("steps as before under reduced motion", async () => {
    setReducedMotion(true);
    renderPage();
    await settlePage();
    fireEvent.change(screen.getByLabelText("Seconds between steps"), { target: { value: "1" } });
    fireEvent.click(autoWander());
    expect(flightMock.handle.start).not.toHaveBeenCalled();
    const before = window.location.hash;
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await settlePage();
    expect(window.location.hash).not.toBe(before);
  });

  it("keeps the last key view and steps as before after the flight errors", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    renderPage();
    await settlePage();
    fireEvent.click(autoWander());
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);

    await act(async () => options().onError(new Error("no worker")));
    await settlePage();
    expect(address().zoomLevel).toBeCloseTo(LAST.zoom);
    expect(overlay().style.opacity).toBe("0");
    // The fallback brings back the seconds box the speeds replaced.
    expect(screen.getByLabelText("Seconds between steps")).toBeTruthy();
    const before = window.location.hash;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    await settlePage();
    expect(window.location.hash).not.toBe(before);
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
  });

  it("logs a flight error with its cause before falling back to stepping", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    flightMock.handle.stop.mockReturnValue(LAST);
    renderPage();
    await settlePage();
    fireEvent.click(autoWander());
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);

    const error = new Error("no worker");
    await act(async () => options().onError(error));
    await settlePage();
    expect(logged).toHaveBeenCalledWith("Flight failed, stepping instead:", error);
  });

  it("stops a running flight when the reader asks for reduced motion, then steps", async () => {
    const change = motionQuery(false);
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();

    await act(async () => change(true));
    await settlePage();
    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
    expect(overlay().style.opacity).toBe("0");
    expect(address().centerX).toBeCloseTo(LAST.centerX);
    expect(address().zoomLevel).toBeCloseTo(LAST.zoom);

    const before = window.location.hash;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    await settlePage();
    expect(window.location.hash).not.toBe(before);
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
  });

  it("leaves a running flight alone on a change that keeps motion allowed", async () => {
    const change = motionQuery(false);
    await turnWalkOn();

    await act(async () => change(false));
    expect(flightMock.handle.stop).not.toHaveBeenCalled();
  });
});

describe("the flight's speed", () => {
  it("shows three speeds with Medium pressed, and no seconds box, while motion is allowed", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const speeds = screen.getByRole("group", { name: "Flight speed" });

    expect(within(speeds).getAllByRole("button").map((button) => button.textContent)).toEqual(["Slow", "Medium", "Fast"]);
    expect(within(speeds).getByRole("button", { name: "Medium" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("Seconds between steps")).toBeNull();
  });

  it("starts a flight at Medium, and a Fast press reaches a flight under way", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(autoWander());
    expect(options().speed).toBe("medium");

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const speeds = screen.getByRole("group", { name: "Flight speed" });
    fireEvent.click(within(speeds).getByRole("button", { name: "Fast" }));
    expect(within(speeds).getByRole("button", { name: "Fast" }).getAttribute("aria-pressed")).toBe("true");
    expect(options().speed).toBe("fast");
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
  });

  it("the pill says Wandering with no countdown while the flight runs", async () => {
    await turnWalkOn();

    expect(autoWander().textContent).toBe("Wandering");
  });
});

describe("the flight's palette while colors cycle", () => {
  async function cycleThenWander(): Promise<void> {
    renderPage();
    vi.mocked(FractalRenderer.prototype.recolour).mockReturnValue(true);
    await settlePage();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByLabelText("Cycle colours"));
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    fireEvent.click(autoWander());
  }

  it("starts with the Shift the canvas was last painted with, not the address bar's", async () => {
    await cycleThenWander();

    const painted = vi.mocked(FractalRenderer.prototype.recolour).mock.calls.at(-1)?.[2]?.shift;
    expect(painted).toBeDefined();
    const settings = flightMock.handle.start.mock.calls[0][0] as FlightSettings;
    expect(settings.shift).toBe(painted);
    expect(painted).not.toBe(address().shift);
  });

  it("gives the flight that follows a finished one the same Shift", async () => {
    await cycleThenWander();
    const first = (flightMock.handle.start.mock.calls[0][0] as FlightSettings).shift;
    expect(first).not.toBe(address().shift);

    await act(async () => options().onDone({ centerX: 0.125, centerY: -0.25, zoom: 3 }));
    await settlePage();

    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    expect((flightMock.handle.start.mock.calls[1][0] as FlightSettings).shift).toBe(first);
  });
});

describe("the picture when a flight ends or pauses", () => {
  const crossfade = () => document.querySelectorAll('canvas[aria-hidden="true"]')[1] as HTMLCanvasElement;
  // Each canvas gets a copy of the shared context with its own drawImage spy, so the two draws can be told apart.
  function spyDraws() {
    const pageDraw = vi.fn();
    const fadeDraw = vi.fn();
    const pageContext = picture().getContext("2d") as CanvasRenderingContext2D;
    const fadeContext = crossfade().getContext("2d") as CanvasRenderingContext2D;
    vi.spyOn(picture(), "getContext").mockReturnValue({ ...pageContext, drawImage: pageDraw } as unknown as CanvasRenderingContext2D);
    vi.spyOn(crossfade(), "getContext").mockReturnValue({ ...fadeContext, drawImage: fadeDraw } as unknown as CanvasRenderingContext2D);
    return { pageDraw, fadeDraw };
  }

  it("puts the flight's last frame on the page before the crossfade copies the page", async () => {
    await turnWalkOn();
    const { pageDraw, fadeDraw } = spyDraws();

    await act(async () => options().onDone({ centerX: 0.125, centerY: -0.25, zoom: 3 }));
    await settlePage();

    expect(pageDraw).toHaveBeenCalledWith(overlay(), 0, 0);
    expect(pageDraw.mock.invocationCallOrder[0]).toBeLessThan(fadeDraw.mock.invocationCallOrder[0]);
  });

  it("puts the flight's frame on the page when a wheel pauses a flight that has moved", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();
    const { pageDraw } = spyDraws();

    fireEvent.wheel(window, { deltaY: -100 });
    expect(pageDraw).toHaveBeenCalledWith(overlay(), 0, 0);
  });

  it.each([
    ["the flight's own start view", () => (flightMock.handle.start.mock.calls[0][0] as FlightSettings).view],
    ["no view", () => null],
  ])("copies nothing to the page when a pause lands on %s", async (_, view) => {
    await turnWalkOn();
    const { pageDraw } = spyDraws();
    flightMock.handle.stop.mockReturnValue(view());

    fireEvent.wheel(window, { deltaY: -100 });
    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
    expect(pageDraw).not.toHaveBeenCalledWith(overlay(), 0, 0);
  });

  it("does not throw when the page has no 2D context to copy onto", async () => {
    flightMock.handle.stop.mockReturnValue(LAST);
    await turnWalkOn();
    vi.spyOn(picture(), "getContext").mockReturnValue(null);

    expect(() => fireEvent.wheel(window, { deltaY: -100 })).not.toThrow();
    expect(flightMock.handle.stop).toHaveBeenCalledTimes(1);
  });
});

describe("the flight's link", () => {
  it("gives every flight a whole-number seed, and two flights different ones", async () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0.25).mockReturnValueOnce(0.75);
    await turnWalkOn();
    await act(async () => options().onDone({ centerX: 0.125, centerY: -0.25, zoom: 3 }));
    await settlePage();

    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    const seeds = flightMock.handle.start.mock.calls.map(
      (call) => (call[0] as FlightSettings).seed,
    );
    expect(seeds).toEqual([1073741824, 3221225472]);
  });

  it("copies the remembered start, seed and speed after a pause", async () => {
    const copied: string[] = [];
    const clipboard = Object.getPrototypeOf(navigator.clipboard) as Clipboard;
    vi.spyOn(clipboard, "writeText").mockImplementation(async (text) => {
      copied.push(String(text));
    });
    window.location.hash = "#v=1&f=julia&k=Dendrite&x=-0.5&y=0.25&z=3&s=fire&r=1&o=0.25&m=circle&i=250&w=800&h=600";
    renderPage();
    await settlePage();
    fireEvent.click(autoWander());
    const start = flightMock.handle.start.mock.calls[0][0] as FlightSettings;
    flightMock.handle.stop.mockReturnValue(LAST);
    fireEvent.wheel(window, { deltaY: -100 });
    await settlePage();
    expect(address().centerX).toBeCloseTo(LAST.centerX);

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const speeds = screen.getByRole("group", { name: "Flight speed" });
    fireEvent.click(within(speeds).getByRole("button", { name: "Fast" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy flight link" }));
    await settlePage();

    expect(copied).toHaveLength(1);
    const url = new URL(copied[0]);
    expect(url.origin).toBe(window.location.origin);
    expect(url.pathname).toBe(window.location.pathname);
    const link = decodeView(url.search.slice(1));
    expect(link).toMatchObject({
      fractalType: start.type,
      variant: start.variant,
      centerX: start.view.centerX,
      centerY: start.view.centerY,
      zoomLevel: start.view.zoom,
      colorScheme: start.scheme,
      reverse: start.reverse,
      shift: start.shift,
      trap: start.trap,
      autoIterationsOn: false,
      maxIterations: 250,
      canvasWidth: 800,
      canvasHeight: 600,
      flight: { seed: start.seed, speed: "medium" },
    });
    expect(link.zoomLevel).not.toBeCloseTo(LAST.zoom);
    expect(screen.getByText("Link copied")).toBeTruthy();
  });

  it("replaces the remembered start when a later flight begins", async () => {
    const copied: string[] = [];
    const clipboard = Object.getPrototypeOf(navigator.clipboard) as Clipboard;
    vi.spyOn(clipboard, "writeText").mockImplementation(async (text) => {
      copied.push(String(text));
    });
    await turnWalkOn();
    const first = flightMock.handle.start.mock.calls[0][0] as FlightSettings;
    await act(async () => options().onDone({ centerX: 0.125, centerY: -0.25, zoom: 3 }));
    await settlePage();
    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    const second = flightMock.handle.start.mock.calls[1][0] as FlightSettings;
    expect(second.seed).not.toBe(first.seed);

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy flight link" }));
    await settlePage();

    const link = decodeView(new URL(copied[0]).search.slice(1));
    expect(link).toMatchObject({
      fractalType: second.type,
      centerX: second.view.centerX,
      centerY: second.view.centerY,
      zoomLevel: second.view.zoom,
      flight: { seed: second.seed, speed: "medium" },
    });
    expect(link.flight?.seed).not.toBe(first.seed);
  });

  it("shows no Copy flight link before any flight has started", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.queryByRole("button", { name: "Copy flight link" })).toBeNull();
  });

  it("hides Copy flight link under reduced motion", async () => {
    const change = motionQuery(false);
    await turnWalkOn();
    change(true);
    await settlePage();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.queryByRole("button", { name: "Copy flight link" })).toBeNull();
  });
});

describe("a flight link", () => {
  const LINK = "#v=1&f=julia&k=Dendrite&x=-0.5&y=0.25&z=3&s=fire&r=1&o=0.25&m=circle&i=250&w=800&h=600&fly=12345&sp=fast";
  const link = decodeView(LINK);
  const started = (index = 0) => flightMock.handle.start.mock.calls[index][0] as FlightSettings;
  const arrive = (fragment: string) => act(() => {
    window.history.replaceState(null, "", fragment);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  it("starts one flight from the link's view, seed and speed, and says Wandering", async () => {
    window.location.hash = LINK;
    renderPage();
    await settlePage();
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
    expect(started()).toMatchObject({
      view: { centerX: link.centerX, centerY: link.centerY, zoom: link.zoomLevel },
      type: link.fractalType, variant: link.variant, scheme: link.colorScheme,
      reverse: link.reverse, shift: link.shift, trap: link.trap,
      seed: link.flight?.seed, speed: link.flight?.speed,
    });
    expect(options().speed).toBe("fast");
    expect(autoWander().textContent).toBe("Wandering");
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(within(screen.getByRole("group", { name: "Flight speed" })).getByRole("button", { name: "Fast" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("shows the link's view and starts nothing under reduced motion", async () => {
    setReducedMotion(true);
    window.location.hash = LINK;
    renderPage();
    await settlePage();
    expect(flightMock.handle.start).not.toHaveBeenCalled();
    expect(address()).toMatchObject({ fractalType: link.fractalType, variant: link.variant, centerX: link.centerX, centerY: link.centerY, zoomLevel: link.zoomLevel, colorScheme: link.colorScheme, reverse: link.reverse, shift: link.shift, trap: link.trap });
    expect(autoWander().textContent).toBe("Auto-wander");
  });
  it("starts its flight when a hashchange brings a flight link", async () => {
    renderPage();
    await settlePage();
    arrive(LINK);
    await settlePage();
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
    expect(started().seed).toBe(link.flight?.seed);
    expect(started().speed).toBe(link.flight?.speed);
    expect(autoWander().textContent).toBe("Wandering");
  });
  it("shows the view and starts nothing in a hidden tab", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    window.location.hash = LINK;
    renderPage();
    await settlePage();
    expect(flightMock.handle.start).not.toHaveBeenCalled();
    expect(address().fractalType).toBe(link.fractalType);
  });
  it("starts no flight from a link after a flight failed on this page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderPage();
    await settlePage();
    fireEvent.click(autoWander());
    await act(async () => options().onError(new Error("no worker")));
    arrive(LINK);
    await settlePage();
    expect(flightMock.handle.start).toHaveBeenCalledTimes(1);
  });
  it("does not fly a fragment that asks for a tour", async () => {
    window.location.hash = `${LINK}&tour=1`;
    renderPage();
    await settlePage();
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(flightMock.handle.start).not.toHaveBeenCalled();
  });
  it("hops and flies on when the link's flight ends", async () => {
    window.location.hash = LINK;
    renderPage();
    await settlePage();
    await act(async () => options().onDone({ centerX: 0.125, centerY: -0.25, zoom: 3 }));
    await settlePage();
    expect(flightMock.handle.start).toHaveBeenCalledTimes(2);
    expect(started(1).seed).not.toBe(link.flight?.seed);
    expect(autoWander().textContent).toBe("Wandering");
  });
});

describe("the flight link's docs", () => {
  it("are in the Auto-wander help and the README", () => {
    const wander = HELP_SECTIONS.find((section) => section.title === "Auto-wander");
    const entry = wander?.entries.find((candidate) => candidate.keys === "Flight link");
    expect(entry?.action).toMatch(/flight replays.*path rules are unchanged/i);
    const readme = readFileSync(join(__dirname, "..", "..", "README.md"), "utf8");
    expect(readme.replace(/\s+/g, " ")).toContain("A flight link replays the same path, as long as the app's path rules are unchanged.");
  });
});
