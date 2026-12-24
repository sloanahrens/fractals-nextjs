// @vitest-environment happy-dom
/**
 * The Presets card as the page behaves: the Settings drawer's Presets card is
 * a dropdown of built-in and saved views, with no row of built-in view buttons,
 * and the drawer holds the custom preset manager.
 *
 * The source-reading assertions this replaces had no user-visible behaviour
 * (they spelled out JSX tags, grid classes and component names), so they were
 * dropped and named on bead fr-hcru; each remaining claim is checked against
 * the rendered page.
 */
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Render the page settled and open the Settings drawer. */
async function openSettings() {
  renderPage();
  await settlePage();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  return screen.getByRole("dialog", { name: "Settings" });
}

function presetLabels(): string[] {
  const select = screen.getByRole("combobox", {
    name: "Presets",
  }) as HTMLSelectElement;
  return Array.from(select.options).map((option) => option.textContent ?? "");
}

describe("the Presets card", () => {
  it("lists a built-in view and a saved view in its dropdown", async () => {
    await openSettings();
    expect(presetLabels()).toContain("Overview");

    fireEvent.click(screen.getByRole("button", { name: /save current/i }));
    fireEvent.change(screen.getByLabelText("Preset Name"), {
      target: { value: "My View" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(presetLabels()).toContain("My View");
  });

  it("has no row of built-in view buttons and keeps the manager in the drawer", async () => {
    const drawer = await openSettings();
    const card = screen
      .getByRole("heading", { name: "Presets" })
      .closest("div") as HTMLElement;

    const presets = screen.getByRole("combobox", { name: "Presets" });
    expect(card.contains(presets)).toBe(true);
    expect(within(card).queryAllByRole("button")).toHaveLength(0);

    expect(within(drawer).getByText("Custom Presets")).toBeTruthy();
    expect(
      within(drawer).getByRole("button", { name: /save current/i }),
    ).toBeTruthy();
  });
});
