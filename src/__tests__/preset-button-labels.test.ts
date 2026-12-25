// @vitest-environment happy-dom
/**
 * The Presets card and the saved-view manager. PresetSelector and
 * CustomPresetManager are rendered alone for what each owns: the dropdown lists
 * the built-in and saved views with no row of buttons, and the manager saves
 * the view on the canvas and lists it. The page keeps the claims that need the
 * page, in one test: the card holds the dropdown and no view buttons, the
 * manager sits in the Settings drawer, and a view saved through the manager
 * reaches the dropdown.
 *
 * The source-reading assertions this replaces had no user-visible behavior
 * (they spelled out JSX tags, grid classes and component names), so they were
 * dropped and named on bead fr-hcru; each remaining claim is checked against
 * what renders.
 */
import { createElement } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CustomPresetManager } from "../components/ui/CustomPresetManager";
import { PresetSelector } from "../components/ui/PresetSelector";
import {
  BUILTIN_PRESETS,
  getCustomPresets,
  saveCustomPreset,
} from "../lib/presets";
import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const OVERVIEW = BUILTIN_PRESETS[0];

/** The Presets dropdown, found by its label. */
function presetSelect(): HTMLSelectElement {
  return screen.getByLabelText("Presets") as HTMLSelectElement;
}

function presetLabels(): string[] {
  return Array.from(presetSelect().options).map(
    (option) => option.textContent ?? "",
  );
}

/** PresetSelector alone, on the Mandelbrot set. */
function renderSelector() {
  return render(
    createElement(PresetSelector, {
      fractal: "mandelbrot",
      onPresetSelect: vi.fn(),
    }),
  );
}

/** CustomPresetManager alone, holding the Overview's settings as the canvas. */
function renderManager() {
  const onPresetsChange = vi.fn();
  const { container } = render(
    createElement(CustomPresetManager, {
      currentBounds: OVERVIEW.bounds,
      currentMaxIterations: OVERVIEW.maxIterations,
      currentColorScheme: OVERVIEW.colorScheme,
      currentReverse: false,
      currentShift: 0,
      currentTrap: null,
      currentCanvasWidth: OVERVIEW.canvasWidth,
      currentCanvasHeight: OVERVIEW.canvasHeight,
      currentFractal: "mandelbrot",
      currentVariant: "",
      onPresetsChange,
    }),
  );
  return { container, onPresetsChange };
}

describe("the Presets dropdown, rendered alone", () => {
  it("lists a built-in view, then a view saved while it is shown", () => {
    renderSelector();
    expect(presetLabels()).toContain("Overview");

    act(() => {
      saveCustomPreset({ ...OVERVIEW, id: "custom-my-view", name: "My View" });
    });

    expect(presetLabels()).toContain("My View");
  });

  it("has no row of buttons, only the dropdown", () => {
    const { container } = renderSelector();
    expect(container.querySelectorAll("button")).toHaveLength(0);
    expect(presetSelect().tagName).toBe("SELECT");
  });
});

describe("the saved-view manager, rendered alone", () => {
  it("saves the view on the canvas under the name typed and lists it", () => {
    const { onPresetsChange } = renderManager();
    fireEvent.click(screen.getByText(/save current/i, { selector: "button" }));
    fireEvent.change(screen.getByLabelText("Preset Name"), {
      target: { value: "My View" },
    });
    fireEvent.click(screen.getByText("Save", { selector: "button" }));

    expect(onPresetsChange).toHaveBeenCalledTimes(1);
    expect(getCustomPresets().map((preset) => preset.name)).toEqual([
      "My View",
    ]);
    expect(screen.getByText("My View")).toBeTruthy();
  });
});

describe("the Presets card on the page", () => {
  // One page test: only the page places the card and the manager in the drawer,
  // and only the page feeds a saved view from the manager to the dropdown.
  it("keeps the dropdown and no view buttons in the card, the manager in the drawer, and lists a view saved through it", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(screen.getByText("Settings", { selector: "button" }));

    const drawer = screen.getByLabelText("Settings");
    const card = screen
      .getByText("Presets", { selector: "h3" })
      .closest("div") as HTMLElement;
    expect(card.contains(presetSelect())).toBe(true);
    expect(card.querySelectorAll("button")).toHaveLength(0);
    expect(presetLabels()).toContain("Overview");

    expect(within(drawer).getByText("Custom Presets")).toBeTruthy();
    fireEvent.click(
      within(drawer).getByText(/save current/i, { selector: "button" }),
    );
    fireEvent.change(within(drawer).getByLabelText("Preset Name"), {
      target: { value: "My View" },
    });
    fireEvent.click(within(drawer).getByText("Save", { selector: "button" }));

    expect(presetLabels()).toContain("My View");
  });
});
