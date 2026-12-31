// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";

import {
  cleanupPage,
  renderPage,
  settlePage,
  testGeneration,
} from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the whole page under happy-dom", () => {
  it("renders the explorer on its opening view", () => {
    renderPage();

    expect(screen.getByRole("img", { name: /Mandelbrot/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Surprise me" })).toBeTruthy();
  });

  it("replaces the opening history entry with the view's link", async () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");

    renderPage();
    await settlePage();

    expect(window.location.hash).toMatch(/^#v=1/);
    expect(replace).toHaveBeenCalledWith(null, "", window.location.hash);
    expect(push).not.toHaveBeenCalled();
    expect(window.history.length).toBe(1);
  });

  it("refuses a finished test's settle and still settles the next page", async () => {
    let release = () => {};
    renderPage();
    const stray = new Promise<void>((r) => {
      release = r;
    }).then(() => settlePage());
    cleanupPage();
    renderPage();
    release();
    await expect(stray).rejects.toThrow("this test has ended");
    await settlePage();
    expect(window.location.hash).toMatch(/^#v=1/);
    expect(screen.getByRole("img", { name: /Mandelbrot/i })).toBeTruthy();
  });

  it("refuses a settle call whose context has no renderPage", async () => {
    renderPage();
    await expect(testGeneration.exit(() => settlePage())).rejects.toThrow(
      "no renderPage",
    );
  });
});
