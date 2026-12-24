// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";

import { renderPage } from "./support/renderPage";

describe("the whole page under happy-dom", () => {
  it("renders the explorer on its opening view", () => {
    renderPage();

    expect(screen.getByRole("img", { name: /Mandelbrot/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Surprise me" })).toBeTruthy();
  });

  it("replaces the opening history entry with the view's link", async () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");

    renderPage();

    await waitFor(() => {
      expect(window.location.hash).toMatch(/^#v=1/);
    });
    expect(replace).toHaveBeenCalledWith(null, "", window.location.hash);
    expect(push).not.toHaveBeenCalled();
    expect(window.history.length).toBe(1);
  });
});
