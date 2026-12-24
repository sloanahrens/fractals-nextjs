// @vitest-environment happy-dom
/**
 * The Custom option of the Julia constant select and the two boxes behind it,
 * as the page behaves: the select offers Custom after the named constants, the
 * boxes appear only for a Julia view on a custom constant, an unreadable entry
 * says why and leaves the view alone, a readable pair changes it, choosing
 * Custom keeps the current frame, and the boxes refill when the constant moves
 * another way.
 *
 * The source-reading assertions this replaces had no user-visible behaviour
 * (statement order inside `editJuliaInput` and `handleVariantSelect`, the sync
 * effect's body, and JSX order), so they were dropped and named on bead
 * fr-xlyn; each remaining claim is checked against the rendered page.
 */
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const NAMED_CONSTANTS = ["Classic", "Dendrite", "Douady rabbit", "Siegel disk"];

/** Render the page settled and open the Settings drawer. */
async function openSettings(): Promise<void> {
  renderPage();
  await settlePage();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
}

function choose(label: string, optionText: string): void {
  const select = screen.getByRole("combobox", {
    name: label,
  }) as HTMLSelectElement;
  const option = Array.from(select.options).find(
    (candidate) => candidate.textContent === optionText,
  );
  if (option === undefined) {
    throw new Error(`${label} offers no "${optionText}" option`);
  }
  fireEvent.change(select, { target: { value: option.value } });
}

async function chooseJuliaConstant(optionText: string): Promise<void> {
  choose("Julia constant", optionText);
  await settlePage();
}

/** Render the Settings drawer with Julia on a custom constant. */
async function openJuliaCustom(): Promise<void> {
  await openSettings();
  choose("Fractal", "Julia");
  await settlePage();
  await chooseJuliaConstant("Custom");
}

function box(label: string): HTMLInputElement {
  return screen.getByLabelText(label) as HTMLInputElement;
}

function viewFields(): URLSearchParams {
  return new URLSearchParams(window.location.hash.replace(/^#/, ""));
}

function frameFields(): (string | null)[] {
  const fields = viewFields();
  return ["x", "y", "z"].map((key) => fields.get(key));
}

function canvasLabel(): string {
  const canvas = document.querySelector('canvas[role="img"]');
  return canvas?.getAttribute("aria-label") ?? "";
}

/** The custom-constant message, found by its status role and its box name. */
function inputStatus(): string | null {
  const status = screen
    .queryAllByRole("status")
    .find((element) => /^(Real|Imaginary)/.test(element.textContent ?? ""));
  return status?.textContent ?? null;
}

describe("the custom Julia constant controls", () => {
  it("offers Custom after the named Julia constants", async () => {
    await openSettings();
    choose("Fractal", "Julia");
    await settlePage();

    const select = screen.getByRole("combobox", {
      name: "Julia constant",
    }) as HTMLSelectElement;
    const labels = Array.from(select.options).map(
      (option) => option.textContent,
    );
    expect(labels).toEqual([...NAMED_CONSTANTS, "Custom"]);
  });

  it("shows the Real and Imaginary boxes only for a Julia custom constant", async () => {
    await openSettings();
    expect(screen.queryByLabelText("Real")).toBeNull();
    expect(screen.queryByLabelText("Imaginary")).toBeNull();

    choose("Fractal", "Julia");
    await settlePage();
    expect(screen.queryByLabelText("Real")).toBeNull();
    expect(screen.queryByLabelText("Imaginary")).toBeNull();

    await chooseJuliaConstant("Custom");
    const real = box("Real");
    const imaginary = box("Imaginary");
    expect(real.getAttribute("inputmode")).toBe("decimal");
    expect(imaginary.getAttribute("inputmode")).toBe("decimal");

    await chooseJuliaConstant("Dendrite");
    expect(screen.queryByLabelText("Real")).toBeNull();
    expect(screen.queryByLabelText("Imaginary")).toBeNull();
  });

  it("reports an unreadable entry and leaves the view unmoved", async () => {
    await openJuliaCustom();
    expect(viewFields().get("k")).toBe("custom:-0.8,0.156");
    const beforeHash = window.location.hash;
    const beforeLabel = canvasLabel();

    fireEvent.change(box("Real"), { target: { value: "abc" } });
    await settlePage();

    expect(inputStatus()).toMatch(/^Real/);
    expect(window.location.hash).toBe(beforeHash);
    expect(canvasLabel()).toBe(beforeLabel);
  });

  it("changes the view for a readable pair", async () => {
    await openJuliaCustom();
    const beforeHash = window.location.hash;

    fireEvent.change(box("Real"), { target: { value: "0.25" } });
    fireEvent.change(box("Imaginary"), { target: { value: "-0.5" } });
    await settlePage();

    expect(window.location.hash).not.toBe(beforeHash);
    expect(viewFields().get("k")).toBe("custom:0.25,-0.5");
    expect(inputStatus()).toBeNull();
  });

  it("starts Custom from the constant drawn without reframing", async () => {
    await openSettings();
    choose("Fractal", "Julia");
    await settlePage();
    const defaultFrame = frameFields();

    fireEvent.click(screen.getByRole("button", { name: "Zoom In" }));
    await settlePage();
    const beforeFrame = frameFields();
    const beforeLabel = canvasLabel();
    expect(beforeFrame).not.toEqual(defaultFrame);

    await chooseJuliaConstant("Custom");

    expect(box("Real").value).toBe("-0.8");
    expect(box("Imaginary").value).toBe("0.156");
    expect(viewFields().get("k")).toBe("custom:-0.8,0.156");
    expect(frameFields()).toEqual(beforeFrame);
    expect(canvasLabel()).toBe(beforeLabel);
  });

  it("refills the boxes when the constant changes another way", async () => {
    await openJuliaCustom();
    expect(box("Real").value).toBe("-0.8");
    expect(box("Imaginary").value).toBe("0.156");

    const fragment = new URLSearchParams({
      v: "1",
      f: "julia",
      k: "custom:0.25,-0.5",
    }).toString();
    act(() => {
      window.history.replaceState(null, "", `#${fragment}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await settlePage();

    expect(box("Real").value).toBe("0.25");
    expect(box("Imaginary").value).toBe("-0.5");
    expect(viewFields().get("k")).toBe("custom:0.25,-0.5");
  });
});
