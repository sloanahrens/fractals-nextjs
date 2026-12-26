// @vitest-environment happy-dom
/**
 * The journey history as the page behaves: which actions add a browser history
 * entry, which add none, and how a fragment change, Back and Forward move it.
 * It renders the page through `renderPage` and reads no source file; the
 * controller's own rules are tested in `src/lib/__tests__/historyController.test.ts`.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Render the page settled, open Settings, and return the pushState spy. */
async function actOnPage() {
  const push = vi.spyOn(window.history, "pushState");
  renderPage();
  await settlePage();
  expect(window.location.hash).toMatch(/^#v=1/);
  push.mockClear();
  fireEvent.click(button("Settings"));
  return push;
}

function button(name: string): HTMLButtonElement {
  return screen.getByText(name, { selector: "button" }) as HTMLButtonElement;
}

function choose(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label, { selector: "select" }), {
    target: { value },
  });
}

function canvasLabel(): string {
  const canvas = document.querySelector('canvas[role="img"]');
  return canvas?.getAttribute("aria-label") ?? "";
}

function enterCoordinates(values: readonly [string, string, string, string]): void {
  ["Min Real", "Max Real", "Min Imaginary", "Max Imaginary"].forEach(
    (label, index) =>
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: values[index] },
      }),
  );
}

/** Act, then assert the page pushed exactly one new history entry. */
async function expectPush(action: () => void, fragment: RegExp): Promise<void> {
  const push = await actOnPage();
  const before = window.location.hash;
  action();
  await settlePage();
  expect(push).toHaveBeenCalledTimes(1);
  const written = push.mock.calls[0][2] as string;
  expect(written).not.toBe(before);
  expect(written).toMatch(fragment);
  expect(window.location.hash).toBe(written);
}

const entriesMade: readonly [string, () => void, RegExp][] = [
  ["a preset", () => choose("Presets", "seahorse-valley"), /^#v=1/],
  ["another fractal type", () => choose("Fractal", "tricorn"), /f=tricorn/],
  ["applied coordinates", () => {
    enterCoordinates(["-1.5", "0.5", "-0.75", "0.75"]);
    fireEvent.click(button("Apply Coordinates"));
  }, /x=-0\.5/],
];

describe("actions that add a history entry", () => {
  it.each(entriesMade)("adds one for %s", async (_name, action, fragment) => {
    await expectPush(action, fragment);
  });

  it("adds one for a named Julia constant", async () => {
    const push = await actOnPage();
    choose("Fractal", "julia");
    await settlePage();
    expect(push).toHaveBeenCalledTimes(1);
    push.mockClear();
    choose("Julia constant", "Dendrite");
    await settlePage();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][2]).toContain("k=Dendrite");
  });
});

describe("actions that add no history entry", () => {
  it("adds none for a custom constant typed in", async () => {
    const push = await actOnPage();
    choose("Fractal", "julia");
    await settlePage();
    expect(push).toHaveBeenCalledTimes(1);
    push.mockClear();
    choose("Julia constant", "custom-option");
    fireEvent.change(screen.getByLabelText("Real"), {
      target: { value: "-0.4" },
    });
    await settlePage();
    expect(window.location.hash).toContain("-0.4");
    expect(push).not.toHaveBeenCalled();
  });

  it("adds none for refused coordinates", async () => {
    const push = await actOnPage();
    const before = window.location.hash;
    enterCoordinates(["2", "1", "-1.5", "1.5"]);
    fireEvent.click(button("Apply Coordinates"));
    await settlePage();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "Min Real must be less than Max Real.",
    );
    expect(push).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(before);
  });

  it("adds none for a zoom button", async () => {
    const push = await actOnPage();
    const before = window.location.hash;
    fireEvent.click(button("Zoom In"));
    await settlePage();
    expect(window.location.hash).not.toBe(before);
    expect(push).not.toHaveBeenCalled();
  });

  it("adds none for reset", async () => {
    const push = await actOnPage();
    choose("Presets", "seahorse-valley");
    await settlePage();
    expect(push).toHaveBeenCalledTimes(1);
    push.mockClear();
    const jumped = window.location.hash;
    fireEvent.click(button("Reset View"));
    await settlePage();
    expect(window.location.hash).not.toBe(jumped);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("fragments and the journey's buttons", () => {
  it("applies a fragment delivered by hashchange", async () => {
    const push = await actOnPage();
    const openingHash = window.location.hash;
    const openingLabel = canvasLabel();
    choose("Presets", "seahorse-valley");
    await settlePage();
    expect(push).toHaveBeenCalledTimes(1);
    const jumpedHash = window.location.hash;
    const jumpedLabel = canvasLabel();
    expect(jumpedLabel).not.toBe(openingLabel);
    push.mockClear();

    for (const [hash, label] of [
      [openingHash, openingLabel],
      [jumpedHash, jumpedLabel],
    ] as const) {
      act(() => {
        window.history.replaceState(null, "", hash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await settlePage();
      expect(canvasLabel()).toBe(label);
    }
    expect(push).not.toHaveBeenCalled();
  });

  it("retraces the entries it added with Back and Forward", async () => {
    const push = await actOnPage();
    const openingHash = window.location.hash;
    const openingLabel = canvasLabel();
    choose("Presets", "seahorse-valley");
    await settlePage();
    expect(push).toHaveBeenCalledTimes(1);
    const jumpedHash = window.location.hash;
    const jumpedLabel = canvasLabel();
    expect(jumpedLabel).not.toBe(openingLabel);
    fireEvent.click(
      within(screen.getByLabelText("Settings")).getByText("Close", {
        selector: "button",
      }),
    );
    expect(button("Back").disabled).toBe(false);
    expect(button("Forward").disabled).toBe(true);

    fireEvent.click(button("Back"));
    await settlePage();
    expect(window.location.hash).toBe(openingHash);
    expect(canvasLabel()).toBe(openingLabel);
    expect(button("Back").disabled).toBe(true);
    expect(button("Forward").disabled).toBe(false);

    fireEvent.click(button("Forward"));
    await settlePage();
    expect(window.location.hash).toBe(jumpedHash);
    expect(canvasLabel()).toBe(jumpedLabel);
    expect(button("Back").disabled).toBe(false);
    expect(button("Forward").disabled).toBe(true);
  });
});
