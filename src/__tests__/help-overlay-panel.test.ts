// @vitest-environment happy-dom
/**
 * The help overlay as the page behaves: the Help button and the `?` key on the
 * window open it modally, `?` typed into a text box does not, the dialog is
 * labelled by its title and lists the help entries, it closes by every way out,
 * and each view key moves the canvas and is named in the help.
 *
 * The source-reading assertions this replaces had no user-visible behaviour
 * (JSX order and prop wiring, exact component source spelling, statement order
 * inside the shortcut effect, and the listener's own cleanup), so they were
 * dropped and named on bead fr-wzny; every remaining claim is checked against
 * the rendered page.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HELP_DIALOG_TITLE, HELP_SECTIONS } from "../lib/helpEntries";
import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const VIEW_KEYS = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "+",
  "-",
];

/** The help dialog, found by the heading that labels it. */
function helpDialog(): HTMLDialogElement {
  const heading = screen.getByRole("heading", { name: HELP_DIALOG_TITLE });
  const dialog = heading.closest("dialog");
  if (!(dialog instanceof HTMLDialogElement)) {
    throw new Error("the help heading is not inside a dialog");
  }
  return dialog;
}

function canvasLabel(): string {
  return (
    document.querySelector('canvas[role="img"]')?.getAttribute("aria-label") ??
    ""
  );
}

/** Render the page and open the help through its button. */
async function openHelp() {
  const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
  renderPage();
  await settlePage();
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  return { showModal, dialog: helpDialog() };
}

describe("opening the help", () => {
  it("opens the modal dialog from the Help button", async () => {
    const { showModal, dialog } = await openHelp();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(true);
  });

  it("opens it from the ? key on the window", async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    renderPage();
    await settlePage();
    fireEvent.keyDown(document.body, { key: "?" });
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(helpDialog().open).toBe(true);
  });

  it("leaves a ? typed into a text box to the box", async () => {
    renderPage();
    await settlePage();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await settlePage();
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    fireEvent.keyDown(screen.getByLabelText("Min Real"), { key: "?" });
    expect(showModal).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("dialog", { name: HELP_DIALOG_TITLE }),
    ).toBeNull();
  });
});

describe("what the dialog shows", () => {
  it("is labelled by its title", async () => {
    const { dialog } = await openHelp();
    const labelled = screen.getByRole("dialog", { name: HELP_DIALOG_TITLE });
    expect(labelled).toBe(dialog);
    expect(dialog.open).toBe(true);
  });

  it("lists every help section and entry", async () => {
    const { dialog } = await openHelp();
    const text = dialog.textContent ?? "";
    for (const section of HELP_SECTIONS) {
      expect(text, section.title).toContain(section.title);
      for (const entry of section.entries) {
        expect(text, entry.keys).toContain(entry.keys);
        expect(text, entry.action).toContain(entry.action);
      }
    }
  });
});

describe("closing the dialog", () => {
  it("closes from the Close button", async () => {
    const { dialog } = await openHelp();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(dialog.open).toBe(false);
  });

  it("closes on its close event and opens again", async () => {
    const { showModal, dialog } = await openHelp();
    act(() => {
      dialog.dispatchEvent(new Event("close"));
    });
    expect(dialog.open).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    expect(showModal).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(true);
  });

  it("closes from a click on the backdrop", async () => {
    const { dialog } = await openHelp();
    fireEvent.click(dialog);
    expect(dialog.open).toBe(false);
  });

  it("stays open when the click lands inside the panel", async () => {
    const { dialog } = await openHelp();
    fireEvent.click(
      within(dialog).getByRole("heading", { name: HELP_DIALOG_TITLE }),
    );
    expect(dialog.open).toBe(true);
  });
});

describe("the view keys in the help and on the canvas", () => {
  it.each(VIEW_KEYS)(
    "moves the canvas with %s, a key the help names",
    async (key) => {
      renderPage();
      await settlePage();
      // The opening view is the widest one, so zoom out has nothing to give
      // until the view has been zoomed in.
      if (key === "-") fireEvent.keyDown(document.body, { key: "+" });
      const before = canvasLabel();
      fireEvent.keyDown(document.body, { key });
      await settlePage();
      expect(canvasLabel()).not.toBe(before);
      fireEvent.click(screen.getByRole("button", { name: "Help" }));
      const dialog = helpDialog();
      expect(dialog.textContent ?? "").toContain(key);
    },
  );
});
