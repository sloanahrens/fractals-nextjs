// @vitest-environment happy-dom
/**
 * A DOM test file opts in per file with the first line above, while
 * `vitest.config.mts` keeps the default environment at Node.
 */
import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Button } from "@/components/ui/Button";

afterEach(cleanup);

describe("the happy-dom environment", () => {
  it("renders a component and answers on its role and text", () => {
    render(createElement(Button, null, "Run"));

    const button = screen.getByRole("button", { name: "Run" });
    expect(button.textContent).toBe("Run");
  });
});
