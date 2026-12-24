/**
 * The page's browser-history rules: write the current entry, push a jump's
 * entry, follow the drawn view in the address bar, keep the view being left,
 * and follow Back and Forward. The browser and clock are passed in, so tests
 * drive the rules with fakes and no DOM.
 */
import type { Journey } from "./journey";
import { linkWriteDelayMs, shouldWriteLink } from "./viewLinkState";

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
  const { journey, browser, now, onChange } = deps;

  let handledJump = 0;
  let lastWrite = 0;

  const write = (fragment: string): void => {
    try { browser.replace(fragment); } catch { /* refused: the journey still records it */ }
    journey.replace(fragment);
    lastWrite = now();
  };

  const push = (fragment: string): void => {
    if (browser.hash() === fragment) return;
    try {
      browser.push(fragment);
    } catch {
      try { browser.replace(fragment); } catch { /* refused too: the journey still takes the step */ }
    }
    journey.push(fragment);
    lastWrite = now();
    onChange();
  };

  return {
    write,
    push,
    follow(link: string, jumpSerial: number): number | null {
      const at = now();
      if (jumpSerial !== handledJump) {
        handledJump = jumpSerial;
        push(link);
        return null;
      }
      if (shouldWriteLink(browser.hash(), link, at, lastWrite)) {
        write(link);
        return null;
      }
      if (browser.hash() !== link) return linkWriteDelayMs(at, lastWrite);
      return null;
    },
    leave(renderedLink: string, currentLink: string): void {
      if (renderedLink === "" || renderedLink !== currentLink) return;
      const leaving = `#${currentLink}`;
      if (browser.hash() !== leaving) write(leaving);
    },
    arrive(): void { journey.arrive(browser.hash()); onChange(); },
  };
}
