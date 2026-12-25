// @vitest-environment happy-dom
/**
 * Where the Share button appears on the rendered page: beside Copy link in the
 * Navigation card, drawn only where the browser has a share sheet, and absent
 * from the markup the server renders even where a sheet exists.
 *
 * What pressing Share does (the sheet's title and link, the fallbacks) was
 * asserted here by the source-reading version of this file; those assertions
 * are `share-sheet-page.test.ts`'s now and were dropped on bead fr-zdx1.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import FractalExplorer from "../app/FractalExplorer";
import { renderPage, settlePage } from "./support/renderPage";

beforeEach(() => vi.useFakeTimers());

const stubbed: [string, PropertyDescriptor | undefined][] = [];

function stub(name: string, value: unknown): void {
  stubbed.push([name, Object.getOwnPropertyDescriptor(navigator, name)]);
  Object.defineProperty(navigator, name, {
    configurable: true,
    writable: true,
    value,
  });
}

afterEach(() => {
  for (const [name, original] of stubbed.splice(0).reverse()) {
    if (original) Object.defineProperty(navigator, name, original);
    else Reflect.deleteProperty(navigator, name);
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Render the page in a browser with a share sheet, or one without: `navigator.share` is the whole test. */
async function renderInBrowser(hasSheet: boolean): Promise<void> {
  stub("share", hasSheet ? () => Promise.resolve() : undefined);
  renderPage();
  await settlePage();
  // The Share button sits in the Settings drawer, which is closed until opened.
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
}

describe("the Share button on the rendered page", () => {
  it("is drawn once, beside Copy link and before Copy tour link", async () => {
    await renderInBrowser(true);

    const shares = screen.getAllByRole("button", { name: "Share" });
    const copy = screen.getByRole("button", { name: "Copy link" });
    const tour = screen.getByRole("button", { name: "Copy tour link" });

    expect(shares).toHaveLength(1);
    expect(shares[0].parentElement).toBe(copy.parentElement);
    expect(copy.nextElementSibling).toBe(shares[0]);
    expect(shares[0].nextElementSibling).toBe(tour);
  });

  it("is not drawn where the browser has no share sheet, and Copy link stands alone", async () => {
    await renderInBrowser(false);

    expect(screen.queryAllByRole("button", { name: "Share" })).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy tour link" })).toBeTruthy();
  });

  it("is not in the markup the server renders, even where a sheet exists", () => {
    stub("share", () => Promise.resolve());

    const markup = renderToStaticMarkup(createElement(FractalExplorer));

    // The sanity check: the markup does carry the buttons either side of Share.
    // The help overlay's key list has a <kbd>Share</kbd>, which is not the button.
    expect(markup).toMatch(/<button[^>]*>Copy link<\/button>/);
    expect(markup).not.toMatch(/<button[^>]*>Share<\/button>/);
  });
});
