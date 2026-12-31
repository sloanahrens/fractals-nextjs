// @vitest-environment happy-dom
/**
 * The Manual Coordinates panel as the page behaves: where its message appears,
 * what an unreadable box and a box of another shape do, and how editing a box
 * clears the message. It renders the page through `renderPage`, reading no
 * source file.
 */
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  MANUAL_FITTED_MESSAGE,
  MANUAL_NUMBER_MESSAGE,
} from "../lib/manualBounds";
import { renderPage } from "./support/renderPage";

const BOXES = ["Min Real", "Max Real", "Min Imaginary", "Max Imaginary"];
const FITTED = [["Min Real", "-1.5"], ["Max Real", "0.5"], ["Min Imaginary", "-0.5"], ["Max Imaginary", "0.5"]];

function openPanel(): void {
  renderPage();
  fireEvent.click(screen.getByText("Settings", { selector: "button" }));
}

function panel(): HTMLElement {
  const heading = screen.getByText("Manual Coordinates", { selector: "h3" });
  if (heading.parentElement === null) {
    throw new Error("the Manual Coordinates heading has no panel");
  }
  return heading.parentElement;
}

function message(role: "alert" | "status"): HTMLElement | null {
  return panel().querySelector(`[role="${role}"]`);
}

function messageOf(role: "alert" | "status"): HTMLElement {
  const found = message(role);
  if (found === null) {
    throw new Error(`the Manual Coordinates panel has no ${role} message`);
  }
  return found;
}

function box(label: string): HTMLInputElement {
  return within(panel()).getByLabelText(label) as HTMLInputElement;
}

function enter(values: Record<string, string>): void {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(box(label), { target: { value } });
  }
}

function enterFitted(): void {
  enter(Object.fromEntries(FITTED));
}

function apply(): void {
  fireEvent.click(
    within(panel()).getByText("Apply Coordinates", { selector: "button" }),
  );
}

function canvasLabel(): string {
  const canvas = document.querySelector('canvas[role="img"]');
  return canvas?.getAttribute("aria-label") ?? "";
}

function expectMessagePlace(message: HTMLElement): void {
  const follows = (first: Node, second: Node) =>
    (first.compareDocumentPosition(second) &
      Node.DOCUMENT_POSITION_FOLLOWING) !==
    0;
  for (const label of BOXES) expect(follows(box(label), message)).toBe(true);
  const button = within(panel()).getByText("Apply Coordinates", {
    selector: "button",
  });
  expect(follows(message, button)).toBe(true);
}

describe("the manual coordinates panel", () => {
  it("shows its message under the four boxes and above Apply Coordinates", () => {
    openPanel();
    enter({ "Min Real": "" });
    apply();
    expectMessagePlace(messageOf("alert"));

    enterFitted();
    apply();
    expectMessagePlace(messageOf("status"));
  });

  it("refuses an unreadable box and leaves the view unmoved", () => {
    openPanel();
    const before = canvasLabel();
    enter({ "Min Real": "" });
    apply();

    expect(messageOf("alert").textContent).toBe(MANUAL_NUMBER_MESSAGE);
    expect(message("status")).toBeNull();
    expect(canvasLabel()).toBe(before);
  });

  it("applies a box of another shape and reports it as a fitted note", () => {
    openPanel();
    const before = canvasLabel();
    enterFitted();
    apply();

    expect(messageOf("status").textContent).toBe(MANUAL_FITTED_MESSAGE);
    expect(message("alert")).toBeNull();
    expect(canvasLabel()).not.toBe(before);
    expect(canvasLabel()).toContain("centre real -0.5, imaginary 0");
  });

  it("clears a refusal when a box is edited", () => {
    openPanel();
    enter({ "Min Real": "" });
    apply();
    expect(message("alert")).toBeTruthy();

    enter({ "Max Real": "0.5" });
    expect(message("alert")).toBeNull();
  });

  it("clears the fitted note when a box is edited", () => {
    openPanel();
    enterFitted();
    apply();
    expect(message("status")).toBeTruthy();

    enter({ "Max Real": "0.6" });
    expect(message("status")).toBeNull();
  });
});
