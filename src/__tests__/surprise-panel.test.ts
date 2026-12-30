// @vitest-environment happy-dom
/**
 * Surprise me and Auto-wander as the page behaves: the top bar's button and
 * what a press does to the view and the journey, the Settings drawer's card
 * and its controls, and what the Help entries call the two.
 *
 * The page is rendered through `renderPage` on fake timers and no source file
 * is read. The source-reading assertions this replaces had no user-visible
 * behaviour (the TopBar and drawer markup, the prop wiring, the handler body
 * and the view object's field list), so they were dropped.
 */
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HELP_SECTIONS } from "../lib/helpEntries";
import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function canvasLabel(): string {
  return (
    document.querySelector('canvas[role="img"]')?.getAttribute("aria-label") ??
    ""
  );
}

/** Render the page settled and open the Settings drawer. */
async function openSettings(): Promise<HTMLElement> {
  renderPage();
  await settlePage();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  return screen.getByRole("dialog", { name: "Settings" });
}

/** The card whose heading reads `title`, inside the Settings dialog. */
function cardFor(dialog: HTMLElement, title: string): HTMLElement {
  const heading = within(dialog).getByRole("heading", { name: title });
  const card = heading.parentElement;
  if (card === null) throw new Error(`the ${title} heading has no card`);
  return card;
}

describe("the Surprise me button", () => {
  it("sits in the top bar after the title and is reachable by Tab", async () => {
    renderPage();
    await settlePage();

    const button = screen.getByRole("button", {
      name: "Surprise me",
    }) as HTMLButtonElement;
    const header = button.closest("header");
    if (header === null) throw new Error("Surprise me is not in the top bar");
    const title = screen.getByRole("heading", { name: "Fractal Explorer" });

    expect(header.contains(title)).toBe(true);
    expect(
      title.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // A native button in the tab order, and the first control the bar offers.
    expect(button.disabled).toBe(false);
    expect(button.tabIndex).toBe(0);
    expect(header.querySelector("button")).toBe(button);
    button.focus();
    expect(document.activeElement).toBe(button);
  });

  it("moves the view and adds exactly one history entry when pressed", async () => {
    const push = vi.spyOn(window.history, "pushState");
    renderPage();
    await settlePage();
    push.mockClear();
    const beforeLabel = canvasLabel();
    const beforeHash = window.location.hash;

    fireEvent.click(screen.getByRole("button", { name: "Surprise me" }));
    await settlePage();

    expect(push).toHaveBeenCalledTimes(1);
    const written = push.mock.calls[0][2] as string;
    expect(written).not.toBe(beforeHash);
    expect(window.location.hash).toBe(written);
    expect(canvasLabel()).not.toBe(beforeLabel);
  });
});

describe("the Auto-wander card in Settings", () => {
  it("is its own card with one checkbox and the three flight speeds, Medium pressed", async () => {
    const dialog = await openSettings();
    const card = cardFor(dialog, "Auto-wander");

    const checkboxes = within(card).getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(1);
    const toggle = within(card).getByRole("checkbox", {
      name: "Auto-wander",
    }) as HTMLInputElement;
    expect(checkboxes[0]).toBe(toggle);
    expect(toggle.checked).toBe(false);

    const speeds = within(card).getByRole("group", { name: "Flight speed" });
    expect(
      within(speeds).getByRole("button", { name: "Medium" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(within(card).queryByLabelText("Seconds between steps")).toBeNull();
    expect(card.textContent).not.toContain("Next step in about");
  });

  it("keeps the seconds box and the countdown under reduced motion", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList);
    const dialog = await openSettings();
    const card = cardFor(dialog, "Auto-wander");

    const toggle = within(card).getByRole("checkbox", { name: "Auto-wander" });
    const interval = within(card).getByLabelText("Seconds between steps") as HTMLInputElement;
    expect(interval.type).toBe("number");
    expect(interval.value).toBe("5");
    expect(within(card).queryByRole("group", { name: "Flight speed" })).toBeNull();

    expect(card.textContent).not.toContain("Next step in about");
    fireEvent.click(toggle);
    expect(
      within(card).getByText(/^Next step in about \d+ s$/).textContent,
    ).toBe("Next step in about 5 s");
  });

  it("is not in the Navigation card", async () => {
    const dialog = await openSettings();
    const card = cardFor(dialog, "Auto-wander");
    const navigation = cardFor(dialog, "Navigation");

    expect(card).not.toBe(navigation);
    expect(
      within(navigation).queryByRole("checkbox", { name: "Auto-wander" }),
    ).toBeNull();
    expect(
      within(navigation).queryByLabelText("Seconds between steps"),
    ).toBeNull();
    expect(navigation.textContent).not.toContain("Auto-wander");
  });
});

describe("what Help calls them", () => {
  it("names Auto-wander and Surprise me, and no random walk", () => {
    const keys = HELP_SECTIONS.flatMap((section) =>
      section.entries.map((entry) => entry.keys),
    );

    expect(keys).toContain("Auto-wander");
    expect(keys).toContain("Surprise me");

    const text = HELP_SECTIONS.map((section) =>
      [section.title, ...section.entries.flatMap((entry) => [entry.keys, entry.action])].join(
        "\n",
      ),
    ).join("\n");
    expect(text).not.toMatch(/random walk/i);
  });
});
