/**
 * The page's browser-history rules: write the current entry, push a jump's
 * entry, keep the view being left, and follow Back and Forward. The browser
 * and clock are passed in, so tests drive the rules with fakes and no DOM.
 */
import type { Journey } from "./journey";

/** The browser operations the rules use; `push` and `replace` may throw. */
export type HistoryBrowser = {
  hash(): string;
  push(fragment: string): void;
  replace(fragment: string): void;
};

export function createHistoryController(deps: {
  journey: Journey; browser: HistoryBrowser;
  now: () => number; onChange: () => void;
}) {
  const { journey, browser, onChange } = deps;

  const write = (fragment: string): void => {
    try { browser.replace(fragment); } catch { /* refused: the journey still records it */ }
    journey.replace(fragment);
  };

  return {
    write,
    push(fragment: string): void {
      if (browser.hash() === fragment) return;
      try {
        browser.push(fragment);
      } catch {
        try { browser.replace(fragment); } catch { /* refused too: the journey still takes the step */ }
      }
      journey.push(fragment);
      onChange();
    },
    leave(renderedLink: string, currentLink: string): void {
      if (renderedLink === "" || renderedLink !== currentLink) return;
      const leaving = `#${currentLink}`;
      if (browser.hash() !== leaving) write(leaving);
    },
    arrive(): void { journey.arrive(browser.hash()); onChange(); },
  };
}
