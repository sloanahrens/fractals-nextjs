// @vitest-environment happy-dom
/** The canvas size a page opens on: 1200 x 900 where the window can show it. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderPage, settlePage } from "./support/renderPage";

function setWindowSize(width: number, height: number): void {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    value: height,
  });
}

function picture(): HTMLCanvasElement {
  return document.querySelector('canvas[role="img"]') as HTMLCanvasElement;
}

function addressFields(): URLSearchParams {
  return new URLSearchParams(window.location.hash.replace(/^#/, ""));
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  setWindowSize(1024, 768);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the default canvas size on the page", () => {
  it("opens 1200 x 900 on a wide window with no size in the fragment, naming none in the bar", async () => {
    setWindowSize(1600, 1000);
    renderPage();
    await settlePage();

    expect(picture().width).toBe(1200);
    expect(picture().height).toBe(900);
    expect(window.location.hash).toMatch(/^#v=1/);
    expect(addressFields().has("w")).toBe(false);
    expect(addressFields().has("h")).toBe(false);
  }, 2500);

  it("keeps 800 x 600 named by a link on a wide window", async () => {
    setWindowSize(1600, 1000);
    window.location.hash = "#v=1&w=800&h=600";
    renderPage();
    await settlePage();

    expect(picture().width).toBe(800);
    expect(picture().height).toBe(600);
  }, 2500);

  it("opens 800 x 600 on a narrow window and writes w=800&h=600 as before", async () => {
    setWindowSize(1024, 768);
    renderPage();
    await settlePage();

    expect(picture().width).toBe(800);
    expect(picture().height).toBe(600);
    expect(addressFields().get("w")).toBe("800");
    expect(addressFields().get("h")).toBe("600");
  }, 2500);
});
