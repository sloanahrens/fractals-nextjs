// @vitest-environment happy-dom
// The page's flight through the real hook and client, with only the Worker stood in for: it records what it is sent and never renders.
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRequest } from "../lib/flightFrame";
import { viewLinkUpdatesFrom } from "../lib/viewLinkState";
import { renderPage, settlePage } from "./support/renderPage";
class FakeWorker {
  readonly url: string;
  readonly posted: FrameRequest[] = [];
  terminated = false;
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(url: URL | string) {
    this.url = String(url);
    workers.push(this);
  }
  postMessage(request: FrameRequest) {
    this.posted.push(request);
  }
  terminate() {
    this.terminated = true;
  }
}

let workers: FakeWorker[] = [];
const autoWander = () => screen.getByLabelText("Auto-wander", { selector: "button" });
const picture = () => document.querySelector('canvas[role="img"]') as HTMLCanvasElement;

beforeEach(() => {
  vi.useFakeTimers();
  workers = [];
  vi.stubGlobal("Worker", FakeWorker);
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as MediaQueryList);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the page's flight wiring", () => {
  it("starts one flight worker, sent the page's view, type and canvas size", async () => {
    renderPage();
    await settlePage();
    const start = viewLinkUpdatesFrom(window.location.hash);
    fireEvent.click(autoWander());

    expect(workers).toHaveLength(1);
    // Vite adds a worker query to the module's URL, so the path is what names the file.
    expect(new URL(workers[0].url).pathname.endsWith("/flightWorker.ts")).toBe(true);
    const [first] = workers[0].posted;
    expect(first.type).toBe(start.fractalType);
    expect(first.view).toEqual({ centerX: start.centerX, centerY: start.centerY, zoom: start.zoomLevel });
    expect(first.width).toBe(picture().width);
    expect(first.height).toBe(picture().height);
  });

  it("ends the flight and brings back the seconds box when the worker answers with an error", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(autoWander());
    const [worker] = workers;
    const [{ id }] = worker.posted;

    await act(async () => worker.onmessage?.({ data: { id, error: "boom" } }));
    await settlePage();

    expect(worker.terminated).toBe(true);
    expect(screen.getByLabelText("Seconds between steps")).toBeTruthy();
  });
});
