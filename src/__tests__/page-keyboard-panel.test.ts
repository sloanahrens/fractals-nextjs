// @vitest-environment happy-dom
/**
 * The rest of the page keyboard, as a visitor meets it: a key the page acts on
 * has its default taken away and a key it ignores keeps it, a key that stops a
 * running tour does not also move the view, and the Help's Keyboard section
 * names the arrow, zoom and reset keys as working anywhere on the page. It
 * renders the page through `renderPage` on fake timers and reads no source file.
 *
 * Which presses move the view are `page-keys-view.test.ts`'s. The assertions
 * that checked the same presses here were dropped in favour of that suite.
 */
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HELP_SECTIONS } from "../lib/helpEntries";
import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The view the canvas says it shows, as the page words it. */
function canvasLabel(): string {
  return document.querySelector('canvas[role="img"]')?.getAttribute("aria-label") ?? "";
}

/** Render the page and let it settle on its opening view. */
async function renderSettled(): Promise<void> {
  renderPage();
  await settlePage();
}

/** Press a key at `target`; true when the page took the browser's default away. */
function prevented(key: string, target: Element = document.body, init: KeyboardEventInit = {}): boolean {
  return fireEvent.keyDown(target, { key, ...init }) === false;
}

describe("the page under test", () => {
  it("renders on fake timers and settles on its opening view", async () => {
    await renderSettled();

    expect(vi.isFakeTimers()).toBe(true);
    expect(canvasLabel()).not.toBe("");
  });
});

describe("the browser's default for a key", () => {
  it("is taken away from a key the page acts on", async () => {
    await renderSettled();

    for (const key of ["ArrowLeft", "+", "-", "R"]) {
      expect(prevented(key), key).toBe(true);
      await settlePage();
    }
  });

  it("is kept for a key the page ignores", async () => {
    await renderSettled();

    expect(prevented("a"), "a").toBe(false);
    expect(prevented("Tab"), "Tab").toBe(false);
    expect(prevented("ArrowRight", document.body, { ctrlKey: true }), "Ctrl+ArrowRight").toBe(false);
  });

  it("is kept for an arrow key typed into a field", async () => {
    await renderSettled();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await settlePage();

    expect(prevented("ArrowRight", screen.getByLabelText("Min Real"))).toBe(false);
  });
});

describe("a key that stops a tour", () => {
  it("stops it without also moving the view", async () => {
    await renderSettled();
    fireEvent.click(screen.getByRole("button", { name: "Tour" }));
    await settlePage();
    // A playing tour hides the top bar, so the Tour button is gone.
    expect(screen.queryByRole("button", { name: "Tour" })).toBeNull();
    const reached = canvasLabel();

    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await settlePage();

    expect(screen.queryByRole("button", { name: "Tour" })).not.toBeNull();
    expect(canvasLabel()).toBe(reached);
  });

  it("lets the next key move the view once the tour has stopped", async () => {
    await renderSettled();
    fireEvent.click(screen.getByRole("button", { name: "Tour" }));
    await settlePage();
    const reached = canvasLabel();
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await settlePage();
    expect(canvasLabel()).toBe(reached);

    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await settlePage();

    expect(canvasLabel()).not.toBe(reached);
  });
});

describe("the Help's Keyboard section", () => {
  const keyboard = HELP_SECTIONS.find((section) => section.title === "Keyboard");

  it("names the arrow, zoom and reset keys", () => {
    expect(keyboard).toBeDefined();
    const keys = keyboard?.entries.map((entry) => entry.keys) ?? [];

    expect(keys).toEqual(
      expect.arrayContaining([
        "ArrowLeft / ArrowRight / ArrowUp / ArrowDown",
        "+ / -",
        "R",
      ]),
    );
  });

  it("says each of those keys works anywhere on the page", () => {
    expect(keyboard).toBeDefined();

    for (const entry of keyboard?.entries ?? []) {
      expect(entry.action, entry.keys).toContain("anywhere on the page");
    }
  });
});
