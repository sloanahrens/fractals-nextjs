/** One history entry per slider gesture: mark on the first step only. */
export function createGestureMark(changesValue: (key: string) => boolean) {
  let marked = false;
  return {
    begin(): void { marked = false; },
    keyDown(key: string, repeat: boolean): void {
      if (!repeat && changesValue(key)) marked = false;
    },
    step(mark: () => void): void {
      if (marked) return;
      marked = true;
      mark();
    },
  };
}
