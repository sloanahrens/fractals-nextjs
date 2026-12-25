// @vitest-environment happy-dom
/**
 * Keys that move the rendered view: arrows pan one step, R resets, and a key
 * aimed at a field, dialog, Math card or held with Ctrl/Meta/Alt is left
 * alone. The key table is pageKeys.test.ts's; this checks the wiring.
 */
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { describeBounds, keyNavigationBounds } from "../lib/canvasNavigation";
import { defaultViewFor } from "../lib/fractalTypes";
import { HELP_DIALOG_TITLE } from "../lib/helpEntries";
import { calculateZoomBounds } from "../lib/mandelbrot";
import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const opening = defaultViewFor("mandelbrot");
const OPENING = calculateZoomBounds(opening.centerX, opening.centerY, opening.zoom);

function canvas(): HTMLCanvasElement {
  const found = document.querySelector('canvas[role="img"]');
  if (!(found instanceof HTMLCanvasElement)) throw new Error("no canvas");
  return found;
}

const label = (): string => canvas().getAttribute("aria-label") ?? "";

const button = (name: string) =>
  screen.getByRole("button", { name }) as HTMLButtonElement;

/** The canvas label after `steps` presses of `key` from the opening view. */
function stepped(key: string, steps = 1): string {
  let bounds = OPENING;
  for (let i = 0; i < steps; i++) bounds = keyNavigationBounds(key, bounds) ?? bounds;
  return describeBounds(bounds, "Mandelbrot");
}

async function movedView(): Promise<string> {
  renderPage();
  await settlePage();
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  await settlePage();
  const moved = label();
  expect(moved).toBe(stepped("ArrowRight"));
  return moved;
}

const movers: readonly [string, () => HTMLElement][] = [
  ["body", () => document.body],
  ["focused canvas", () => {
    const picture = canvas();
    picture.focus();
    return picture;
  }],
];

describe("keys that move the view", () => {
  it.each(movers)("pans one step from the %s and R resets", async (_name, targetOf) => {
    renderPage();
    await settlePage();
    const openingLabel = stepped("ArrowRight", 0);
    expect(label()).toBe(openingLabel);
    const target = targetOf();
    await settlePage();
    expect(document.activeElement).toBe(target);

    fireEvent.keyDown(target, { key: "ArrowRight" });
    await settlePage();
    expect(label()).toBe(stepped("ArrowRight"));
    expect(label()).not.toBe(stepped("ArrowRight", 2));

    fireEvent.keyDown(target, { key: "R" });
    await settlePage();
    expect(label()).toBe(openingLabel);
  });
});

const targets: readonly [string, (() => void) | null, () => Element][] = [
  ["a text input", () => fireEvent.click(button("Settings")), () => screen.getByLabelText("Min Real")],
  ["a dialog", () => fireEvent.click(button("Help")), () => screen.getByRole("dialog", { name: HELP_DIALOG_TITLE })],
  ["the Math card", null, () => within(screen.getByRole("region", { name: /^Math:/ })).getByRole("heading")],
];

describe("keys the view leaves alone", () => {
  it.each(targets)("ignores a key aimed at %s", async (_name, open, target) => {
    const moved = await movedView();
    open?.();
    await settlePage();
    const aimed = target();
    for (const key of ["ArrowRight", "r"]) {
      fireEvent.keyDown(aimed, { key });
      await settlePage();
      expect(label(), key).toBe(moved);
    }
  });

  it.each(["ctrlKey", "metaKey", "altKey"] as const)("ignores a key with %s held", async (modifier) => {
    const moved = await movedView();
    for (const key of ["ArrowRight", "r"]) {
      fireEvent.keyDown(document.body, { key, [modifier]: true });
      await settlePage();
      expect(label(), key).toBe(moved);
    }
  });
});
