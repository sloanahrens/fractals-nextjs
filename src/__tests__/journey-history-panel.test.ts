/**
 * The journey history: the parts of it that live in the page
 *
 * Which handlers make a history entry, and the order the page's listener and
 * mount take, are decided in `FractalExplorer.tsx`; what an entry does is the
 * history controller's (`historyController.test.ts`). The suite runs in Node
 * with no DOM, so this reads the page source, the way the share link tests here
 * do. What the journey itself does is `journey.test.ts`'s business.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const page = readFileSync(
  fileURLToPath(new URL("../app/FractalExplorer.tsx", import.meta.url)),
  "utf8",
);

/** The body of a `const NAME = ...` function in the page, braces and all. */
function functionBody(name: string): string {
  const declaration = page.indexOf(`const ${name} = `);
  if (declaration === -1) throw new Error(`${name} is not in the page`);

  const open = page.indexOf("{", declaration);
  let depth = 0;

  for (let index = open; index < page.length; index++) {
    if (page[index] === "{") depth++;
    if (page[index] === "}" && --depth === 0) {
      return page.slice(open, index + 1);
    }
  }

  throw new Error(`unbalanced braces in ${name}`);
}

describe("the handlers that make a history entry", () => {
  it.each([
    "applyManualCoordinates",
    "handleFractalTypeChange",
    "handleVariantSelect",
    "handlePresetSelect",
  ])("%s begins a jump", (handler) => {
    expect(functionBody(handler)).toContain("beginJump()");
  });

  it("begins a jump for a named constant but not for a custom one typed in", () => {
    const select = functionBody("handleVariantSelect");

    // The named pick is a jump; the Custom option changes the controls and not
    // the picture, so it is not one.
    expect(select.indexOf("beginJump()")).toBeLessThan(
      select.indexOf("handleVariantChange(value)"),
    );
    // Every readable keystroke reaches this handler, so it makes no entry.
    expect(functionBody("handleVariantChange")).not.toContain("beginJump");
    expect(functionBody("editJuliaInput")).not.toContain("beginJump");
  });

  it("does not begin a jump for a gesture, a zoom button or a walk step", () => {
    expect(functionBody("applyView")).not.toContain("beginJump");
    expect(functionBody("handleViewChange")).not.toContain("beginJump");
    expect(functionBody("handleCenterChange")).not.toContain("beginJump");
    expect(functionBody("resetToDefault")).not.toContain("beginJump");
  });

  it("does not begin a jump when Apply Coordinates refuses its boxes", () => {
    const apply = functionBody("applyManualCoordinates");

    expect(apply.indexOf("if (!checked.ok)")).toBeLessThan(
      apply.indexOf("beginJump()"),
    );
  });
});

describe("the entry a jump makes", () => {
  it("leaves the view being left before the jump counts", () => {
    expect(functionBody("beginJump")).toMatch(
      /writeLeavingView\(\);\s*setJumpSerial\(/,
    );
  });
});

describe("Back and Forward", () => {
  it("stop the tour and the walk, tell the history, then apply the fragment", () => {
    const start = page.indexOf('window.addEventListener("hashchange"');
    const listener = page.slice(
      page.lastIndexOf("useEffect(", start),
      page.indexOf("}, [", start),
    );

    expect(listener).toMatch(
      /tourMode\.stop\(\);[\s\S]*giveUpWalk\(\);[\s\S]*historyController\.arrive\(\);[\s\S]*applyViewLink\(window\.location\.hash\);/,
    );
    // One path: there is no popstate listener beside it.
    expect(page).not.toContain('"popstate"');
  });

  it("start from the entry the page opened on", () => {
    expect(page).toContain("journey.replace(link.fragment)");
  });
});
