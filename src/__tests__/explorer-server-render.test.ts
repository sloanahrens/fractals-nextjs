/**
 * The explorer rendered on the server, where there is no `window` or
 * `document`. Next runs the page's render on the server as well as in the
 * browser, so a render-time read of the browser globals answers 500 on every
 * request. This suite is in the default node environment on purpose.
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import FractalExplorer from "../app/FractalExplorer";

describe("the explorer's server render", () => {
  it("succeeds and holds the canvas", () => {
    const markup = renderToString(createElement(FractalExplorer));

    expect(markup).toContain('<canvas role="img"');
  }, 2500);
});
