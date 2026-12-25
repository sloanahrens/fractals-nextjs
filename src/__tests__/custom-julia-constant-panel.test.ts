// @vitest-environment happy-dom
/**
 * The Custom option of the Julia constant select and the two boxes behind it,
 * as the page behaves: the select offers Custom after the named constants, the
 * boxes appear only for a Julia view on a custom constant, an unreadable entry
 * says why and leaves the view alone, a readable pair changes it, choosing
 * Custom keeps the current frame, and the boxes refill when the constant moves
 * another way.
 *
 * Every test opens its view by a link, so reaching the starting view costs one
 * render instead of walking through Settings.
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
const MANDELBROT_LINK = "#v=1&f=mandelbrot";
const CLASSIC_LINK = "#v=1&f=julia&k=Classic";
const DENDRITE_LINK = "#v=1&f=julia&k=Dendrite";
const CUSTOM_LINK = "#v=1&f=julia&k=custom:-0.8,0.156";
const ZOOMED_JULIA_LINK = "#v=1&f=julia&k=Classic&x=0.1&y=-0.2&z=2";

/** Open the page settled on the view a link names. */
async function openAt(fragment: string): Promise<void> {
  window.location.hash = fragment;
  renderPage();
  await settlePage();
}

function selectFor(label: string): HTMLSelectElement {
  const labelElement = screen.getByText(label, { selector: "label" });
  const id = labelElement.getAttribute("for");
  const select = id === null ? null : document.getElementById(id);
  if (select === null) throw new Error(`no select labelled ${label}`);
  return select as HTMLSelectElement;
}

function choose(label: string, optionText: string): void {
  const select = selectFor(label);
  const option = Array.from(select.options).find(
    (candidate) => candidate.textContent === optionText,
  );
  if (option === undefined) {
    throw new Error(`${label} offers no "${optionText}" option`);
  }
  fireEvent.change(select, { target: { value: option.value } });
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
  const status = Array.from(document.querySelectorAll('[role="status"]')).find(
    (element) => /^(Real|Imaginary)/.test(element.textContent ?? ""),
  );
  return status?.textContent ?? null;
}

describe("the custom Julia constant controls", () => {
  it("offers Custom after the named Julia constants", async () => {
    await openAt(CLASSIC_LINK);

    const select = selectFor("Julia constant");
    const labels = Array.from(select.options).map(
      (option) => option.textContent,
    );
    expect(labels).toEqual([...NAMED_CONSTANTS, "Custom"]);
  });

  it("shows no Real or Imaginary boxes for the Mandelbrot set", async () => {
    await openAt(MANDELBROT_LINK);
    expect(screen.queryByLabelText("Real")).toBeNull();
    expect(screen.queryByLabelText("Imaginary")).toBeNull();
  });

  it("shows no Real or Imaginary boxes for a named Julia constant", async () => {
    await openAt(CLASSIC_LINK);
    expect(screen.queryByLabelText("Real")).toBeNull();
    expect(screen.queryByLabelText("Imaginary")).toBeNull();
  });

  it("shows the Real and Imaginary boxes for a Julia custom constant", async () => {
    await openAt(CUSTOM_LINK);
    const real = box("Real");
    const imaginary = box("Imaginary");
    expect(real.getAttribute("inputmode")).toBe("decimal");
    expect(imaginary.getAttribute("inputmode")).toBe("decimal");
  });

  it("shows no Real or Imaginary boxes for the Dendrite constant", async () => {
    await openAt(DENDRITE_LINK);
    expect(screen.queryByLabelText("Real")).toBeNull();
    expect(screen.queryByLabelText("Imaginary")).toBeNull();
  });

  it("reports an unreadable entry and leaves the view unmoved", async () => {
    await openAt(CUSTOM_LINK);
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
    await openAt(CUSTOM_LINK);
    const beforeHash = window.location.hash;

    fireEvent.change(box("Real"), { target: { value: "0.25" } });
    fireEvent.change(box("Imaginary"), { target: { value: "-0.5" } });
    await settlePage();

    expect(window.location.hash).not.toBe(beforeHash);
    expect(viewFields().get("k")).toBe("custom:0.25,-0.5");
    expect(inputStatus()).toBeNull();
  });

  it("starts Custom from the constant drawn without reframing", async () => {
    await openAt(ZOOMED_JULIA_LINK);
    const beforeFrame = frameFields();
    const beforeLabel = canvasLabel();
    expect(beforeFrame).not.toEqual(["0", "0", "1"]);

    choose("Julia constant", "Custom");
    await settlePage();

    expect(box("Real").value).toBe("-0.8");
    expect(box("Imaginary").value).toBe("0.156");
    expect(viewFields().get("k")).toBe("custom:-0.8,0.156");
    expect(frameFields()).toEqual(beforeFrame);
    expect(canvasLabel()).toBe(beforeLabel);
  });

  it("refills the boxes when the constant changes another way", async () => {
    await openAt(CUSTOM_LINK);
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
