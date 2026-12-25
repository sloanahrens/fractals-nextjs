// @vitest-environment happy-dom
/**
 * The help overlay. HelpDialog is rendered alone for what the dialog shows and
 * what it reports: its title, its entries, Close, a close event, a backdrop
 * click, and a click inside the panel. The page keeps what the page owns: the
 * Help button and the `?` key open it, a `?` typed in a text box does not,
 * Close and a backdrop click close it and the Help button reopens it (one
 * test, because the lone component's `open` prop never changes), and each view
 * key moves the canvas and is named in the help.
 *
 * The source-reading assertions this replaces had no user-visible behavior
 * (JSX order and prop wiring, exact component source spelling, statement order
 * inside the shortcut effect, and the listener's own cleanup), so they were
 * dropped and named on bead fr-wzny; every remaining claim is checked against
 * what renders.
 */
import { createElement } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HelpDialog } from "../components/ui/HelpDialog";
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

/** The help dialog, found by the title that labels it. */
function helpDialog(): HTMLDialogElement {
  const dialog = screen.getByLabelText(HELP_DIALOG_TITLE);
  if (!(dialog instanceof HTMLDialogElement)) {
    throw new Error("the help title does not label a dialog");
  }
  return dialog;
}

/** HelpDialog alone, open, with its onClose spied. No page, no settle. */
function renderHelpDialog() {
  const onClose = vi.fn();
  render(createElement(HelpDialog, { open: true, onClose }));
  return { onClose, dialog: helpDialog() };
}

function canvasLabel(): string {
  return (
    document.querySelector('canvas[role="img"]')?.getAttribute("aria-label") ??
    ""
  );
}

/** Click the Help button, found by its text among the page's buttons. */
function clickHelpButton() {
  fireEvent.click(screen.getByText("Help", { selector: "button" }));
}

/** Render the page and open the help through its button. */
async function openHelp() {
  const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
  renderPage();
  await settlePage();
  clickHelpButton();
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
    fireEvent.click(screen.getByText("Settings", { selector: "button" }));
    await settlePage();
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    fireEvent.keyDown(screen.getByLabelText("Min Real"), { key: "?" });
    expect(showModal).not.toHaveBeenCalled();
    expect(helpDialog().open).toBe(false);
  });

});

describe("closing and reopening the dialog on the page", () => {
  // The one page test of closing: the page wires Close, a close event and a
  // backdrop click to the dialog, and the Help button reopens it. Only the page
  // can show the dialog shut, so this is not moved to HelpDialog alone.
  it("closes with Close, a close event and a backdrop click, reopening between", async () => {
    const { showModal, dialog } = await openHelp();
    fireEvent.click(within(dialog).getByText("Close", { selector: "button" }));
    expect(dialog.open).toBe(false);

    clickHelpButton();
    expect(showModal).toHaveBeenCalledTimes(2);
    expect(dialog.open).toBe(true);

    act(() => {
      dialog.dispatchEvent(new Event("close"));
    });
    expect(dialog.open).toBe(false);

    clickHelpButton();
    expect(showModal).toHaveBeenCalledTimes(3);
    expect(dialog.open).toBe(true);

    fireEvent.click(dialog);
    expect(dialog.open).toBe(false);
  });
});

describe("what the dialog shows, rendered alone", () => {
  it("is labeled by its title", () => {
    const { dialog } = renderHelpDialog();
    expect(dialog.open).toBe(true);
  });

  it("lists every help section and entry", () => {
    const { dialog } = renderHelpDialog();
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

describe("closing the dialog, rendered alone", () => {
  it("reports the Close button to onClose", () => {
    const { onClose, dialog } = renderHelpDialog();
    fireEvent.click(within(dialog).getByText("Close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("reports its close event to onClose", () => {
    const { onClose, dialog } = renderHelpDialog();
    act(() => {
      dialog.dispatchEvent(new Event("close"));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("reports a click on the backdrop to onClose", () => {
    const { onClose, dialog } = renderHelpDialog();
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not report a click inside the panel to onClose", () => {
    const { onClose, dialog } = renderHelpDialog();
    fireEvent.click(within(dialog).getByText(HELP_DIALOG_TITLE));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the view keys in the help and on the canvas", () => {
  it.each(VIEW_KEYS)(
    "moves the canvas with %s, a key the help names",
    async (key) => {
      // The widest view has nothing to zoom out to, so the zoom-out row starts
      // from a link that is already zoomed in, set before the one render.
      if (key === "-") window.location.hash = "#v=1&f=mandelbrot&z=2";
      renderPage();
      await settlePage();
      const before = canvasLabel();
      fireEvent.keyDown(document.body, { key });
      await settlePage();
      expect(canvasLabel()).not.toBe(before);
      clickHelpButton();
      const dialog = helpDialog();
      expect(dialog.textContent ?? "").toContain(key);
      // Only the zoom-out row sets the hash. Clear it after every row so no
      // later test starts from it; the page read it on its one render already.
      window.location.hash = "";
    },
  );
});
