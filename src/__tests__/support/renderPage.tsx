/**
 * Whole-page happy-dom harness for `FractalExplorer`.
 *
 * It renders the page's default export and stubs only the browser boundaries
 * happy-dom cannot run: the 2D canvas contexts, the renderer's pixel drawing,
 * and the network the version footer asks for. The page's own handlers and the
 * rules in `src/lib` run as they do in the browser.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createElement } from "react";
import {
  act,
  cleanup,
  render,
  type RenderResult,
} from "@testing-library/react";
import { afterEach, vi } from "vitest";

import FractalExplorer from "../../app/FractalExplorer";
import { FractalRenderer } from "../../lib/fractalRenderer";
import { resetMathCardMemory } from "../../lib/mathCard";
import { LINK_WRITE_INTERVAL_MS } from "../../lib/viewLinkState";

/** A 2D context that accepts every drawing call the page makes and reads as blank pixels. */
function fakeContext(): CanvasRenderingContext2D {
  return {
    createImageData: (width: number, height: number) =>
      new ImageData(width, height),
    getImageData: (_x: number, _y: number, width: number, height: number) =>
      new ImageData(width, height),
    putImageData: () => {},
    drawImage: () => {},
    fillRect: () => {},
    clearRect: () => {},
    imageSmoothingEnabled: false,
    fillStyle: "",
  } as unknown as CanvasRenderingContext2D;
}

function patchGetContext(target: { prototype: object } | undefined): () => void {
  if (target === undefined) return () => {};

  const descriptor = Object.getOwnPropertyDescriptor(
    target.prototype,
    "getContext",
  );
  const context = fakeContext();

  Object.defineProperty(target.prototype, "getContext", {
    configurable: true,
    writable: true,
    value: (contextId: string) => (contextId === "2d" ? context : null),
  });

  return () => {
    if (descriptor) {
      Object.defineProperty(target.prototype, "getContext", descriptor);
    }
  };
}

let restoreDom: (() => void) | null = null;

// A page test that times out keeps running while the next test starts. Each
// test's async context carries the generation it rendered in, and cleanupPage
// raises the generation so the stray test's later settlePage calls are refused.
export const testGeneration = new AsyncLocalStorage<number>();
let generation = 0;

// happy-dom queues a `hashchange` for every history call; browsers fire none
// for pushState/replaceState. Drop those events (happy-dom fills `newURL`, a
// test's leaves it empty) and dispatch Back/Forward's synchronously.
function browserHistoryEvents(): () => void {
  const onHashChange = (event: Event) => {
    if ((event as HashChangeEvent).newURL) event.stopImmediatePropagation();
  };
  window.addEventListener("hashchange", onHashChange, true);
  const history = window.history;
  const restores = [
    () => window.removeEventListener("hashchange", onHashChange, true),
  ];
  for (const name of ["back", "forward"] as const) {
    const original = history[name];
    history[name] = function (this: History) {
      const before = window.location.hash;
      original.call(this);
      if (window.location.hash !== before)
        window.dispatchEvent(new HashChangeEvent("hashchange"));
    };
    restores.push(() => { history[name] = original; });
  }
  return () => restores.reverse().forEach((restore) => restore());
}

function installBrowserStubs(): void {
  if (restoreDom !== null) return;

  const restores = [
    patchGetContext(globalThis.HTMLCanvasElement),
    patchGetContext(
      typeof OffscreenCanvas === "undefined" ? undefined : OffscreenCanvas,
    ),
    browserHistoryEvents(),
  ];

  // Painting an 800x600 canvas is the one thing happy-dom has no backend for.
  // The page's own draw effect still runs and settles on the view's link; the
  // pixel work is what the fake renderer stands in for.
  const renderSpy = vi
    .spyOn(FractalRenderer.prototype, "renderFractal")
    .mockImplementation(async (_config, onProgress) => {
      onProgress?.(1);
    });
  const previewSpy = vi
    .spyOn(FractalRenderer.prototype, "renderPreview")
    .mockResolvedValue(undefined);
  const recolourSpy = vi
    .spyOn(FractalRenderer.prototype, "recolour")
    .mockReturnValue(false);
  const cancelSpy = vi
    .spyOn(FractalRenderer.prototype, "cancelRender")
    .mockImplementation(() => {});
  const clearSpy = vi
    .spyOn(FractalRenderer.prototype, "clear")
    .mockImplementation(() => {});
  restores.push(
    () => renderSpy.mockRestore(),
    () => previewSpy.mockRestore(),
    () => recolourSpy.mockRestore(),
    () => cancelSpy.mockRestore(),
    () => clearSpy.mockRestore(),
  );

  // The version footer asks `/api/version`; a DOM test has no server and must
  // not touch the network, so the request is refused as a browser without one
  // would see it.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() =>
    Promise.reject(new Error("network disabled in DOM tests"))) as typeof fetch;
  restores.push(() => {
    globalThis.fetch = originalFetch;
  });

  restoreDom = () => {
    for (const restore of restores.reverse()) restore();
  };
}

/**
 * End the current page and raise its generation. Each test's afterEach runs
 * it; exported so a test can end its page and stand in for the test after it.
 */
export function cleanupPage(): void {
  generation += 1;
  cleanup();
  restoreDom?.();
  restoreDom = null;
  resetMathCardMemory();
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
  } catch {
    // A storage that refuses to be reached is already empty enough.
  }
  if (window.location.hash !== "" || window.location.search !== "") {
    window.history.replaceState(null, "", window.location.pathname);
  }
}

afterEach(cleanupPage);

/** Render the whole explorer page into a fresh testing-library container. */
export function renderPage(): RenderResult {
  testGeneration.enterWith(generation);
  installBrowserStubs();
  return render(createElement(FractalExplorer));
}

/**
 * Advance the fake clock past the address-bar write inside `act`. Fails closed:
 * refuses a call outside a page test's async context and one from a page test
 * that has already ended.
 */
export async function settlePage(): Promise<void> {
  const store = testGeneration.getStore();
  if (store === undefined) {
    throw new Error("settlePage: no renderPage in this test's context");
  }
  if (store !== generation) {
    throw new Error("this test has ended");
  }
  await act(() => vi.advanceTimersByTimeAsync(LINK_WRITE_INTERVAL_MS + 1));
}
