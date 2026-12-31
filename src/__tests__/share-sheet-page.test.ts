// @vitest-environment happy-dom
/**
 * What pressing Share does on the rendered page: the sheet is handed a title
 * and the same link Copy link copies; a sheet that refuses the payload or
 * fails copies the link instead; a dismissed sheet copies nothing.
 */
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TITLE } from "../lib/siteText";
import { renderPage, settlePage } from "./support/renderPage";

type Payload = { title: string; url: string };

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

function button(name: string): HTMLButtonElement {
  return screen.getByText(name, { selector: "button" }) as HTMLButtonElement;
}

/** Render the page with browser stubs, open Settings, return the recorders. */
async function openSettings(options: {
  share?: (payload: Payload) => Promise<void>;
  canShare?: (payload: Payload) => boolean;
}): Promise<{ copied: string[]; shared: Payload[] }> {
  const copied: string[] = [];
  const shared: Payload[] = [];
  stub("clipboard", {
    writeText: (url: string) => {
      copied.push(url);
      return Promise.resolve();
    },
  });
  stub("share", (payload: Payload) => {
    shared.push(payload);
    return options.share ? options.share(payload) : Promise.resolve();
  });
  stub("canShare", (payload: Payload) =>
    options.canShare ? options.canShare(payload) : true,
  );
  renderPage();
  await settlePage();
  fireEvent.click(button("Settings"));
  return { copied, shared };
}

describe("pressing Share", () => {
  it("hands the sheet the view's title and the link Copy link copies", async () => {
    const { copied, shared } = await openSettings({});
    fireEvent.click(button("Copy link"));
    await settlePage();
    fireEvent.click(button("Share"));
    await settlePage();

    expect(copied).toHaveLength(1);
    expect(shared).toHaveLength(1);
    expect(shared[0].url).toBe(copied[0]);
    expect(shared[0].title).toMatch(/^Mandelbrot set, .+x - /);
    expect(shared[0].title.endsWith(` - ${TITLE}`)).toBe(true);
  });

  it("copies the link instead when the browser refuses the payload", async () => {
    const { copied, shared } = await openSettings({ canShare: () => false });
    fireEvent.click(button("Share"));
    await settlePage();

    expect(shared).toHaveLength(0);
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatch(/\?v=1/);
  });

  it("copies the link instead when the sheet fails to open", async () => {
    const { copied, shared } = await openSettings({
      share: () => Promise.reject(new Error("sheet failed")),
    });
    fireEvent.click(button("Share"));
    await settlePage();

    expect(shared).toHaveLength(1);
    expect(copied).toEqual([expect.stringMatching(/\?v=1/)]);
  });

  it("copies nothing when the visitor dismisses the sheet", async () => {
    const { copied, shared } = await openSettings({
      share: () =>
        Promise.reject(
          Object.assign(new Error("dismissed"), { name: "AbortError" }),
        ),
    });
    fireEvent.click(button("Share"));
    await settlePage();

    expect(shared).toHaveLength(1);
    expect(copied).toHaveLength(0);
  });
});
