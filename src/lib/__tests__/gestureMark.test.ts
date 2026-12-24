import { describe, expect, it } from "vitest";
import { createGestureMark } from "../gestureMark";

function setup() {
  const marks: string[] = [];
  const mark = createGestureMark((key) => key === "ArrowUp");
  const step = (name: string) => mark.step(() => marks.push(name));
  return { mark, marks, step };
}

describe("createGestureMark", () => {
  it("marks the first step and no later step", () => {
    const s = setup();
    s.step("one"); s.step("two");
    expect(s.marks).toEqual(["one"]);
  });

  it.each([
    ["begin", (m: ReturnType<typeof createGestureMark>) => m.begin()],
    ["a non-repeat key that changes the value", (m: ReturnType<typeof createGestureMark>) => m.keyDown("ArrowUp", false)],
  ])("marks again after %s", (_label, restart) => {
    const s = setup();
    s.step("one"); restart(s.mark); s.step("two");
    expect(s.marks).toEqual(["one", "two"]);
  });

  it.each([
    ["a repeat key", "ArrowUp", true],
    ["another key", "Enter", false],
  ])("does not mark again after %s", (_label, key, repeat) => {
    const s = setup();
    s.step("one"); s.mark.keyDown(key, repeat); s.step("two");
    expect(s.marks).toEqual(["one"]);
  });

  it("calls the mark given to that step", () => {
    const calls: string[] = [];
    const mark = createGestureMark(() => false);
    mark.step(() => calls.push("first"));
    mark.begin();
    mark.step(() => calls.push("second"));
    expect(calls).toEqual(["first", "second"]);
  });
});
