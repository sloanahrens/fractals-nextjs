import { describe, expect, it } from "vitest";
import { createHistoryController, type HistoryBrowser } from "../historyController";
import { Journey } from "../journey";

function setup(hash = "") {
  const entries = [hash];
  let index = 0;
  const calls: string[] = [];
  const refuse = { push: false, replace: false };
  const clock = { now: 100 };
  const browser: HistoryBrowser = {
    hash: () => entries[index],
    push: (f) => {
      calls.push(`push ${f}`); if (refuse.push) throw new Error("push");
      entries.splice(++index, entries.length, f);
    },
    replace: (f) => {
      calls.push(`replace ${f}`); if (refuse.replace) throw new Error("replace");
      entries[index] = f;
    },
  };
  const journey = new Journey(); if (hash) journey.replace(hash);
  const controller = createHistoryController({
    journey, browser, now: () => clock.now, onChange: () => calls.push("change"),
  });
  return { controller, journey, entries, calls, refuse, clock };
}

describe("write", () => {
  it("replaces the entry and the journey's current view", () => {
    const s = setup("#a"); s.controller.write("#b");
    expect([s.entries, s.journey.visited]).toEqual([["#b"], ["#b"]]);
  });
  it("still replaces the journey when browser.replace throws", () => {
    const s = setup("#a"); s.refuse.replace = true;
    expect(() => s.controller.write("#b")).not.toThrow();
    expect([s.entries, s.journey.visited]).toEqual([["#a"], ["#b"]]);
  });
});

describe("push", () => {
  it("adds one entry, advances the journey and calls onChange", () => {
    const s = setup("#a"); s.controller.push("#b");
    expect([s.entries, s.journey.visited, s.calls]).toEqual([["#a", "#b"], ["#a", "#b"], ["push #b", "change"]]);
  });
  it("falls back to replace when browser.push throws", () => {
    const s = setup("#a"); s.refuse.push = true; s.controller.push("#b");
    expect([s.entries, s.journey.visited, s.calls]).toEqual([["#b"], ["#a", "#b"], ["push #b", "replace #b", "change"]]);
  });
  it("keeps the step when the fallback replace also throws", () => {
    const s = setup("#a"); s.refuse.push = s.refuse.replace = true;
    expect(() => s.controller.push("#b")).not.toThrow();
    expect([s.entries, s.journey.visited, s.calls]).toEqual([["#a"], ["#a", "#b"], ["push #b", "replace #b", "change"]]);
  });
  it("does nothing for the fragment the bar already holds", () => {
    const s = setup("#a"); s.controller.push("#a");
    expect([s.entries, s.calls, s.journey.visited]).toEqual([["#a"], [], ["#a"]]);
  });
});

describe("leave", () => {
  it("writes the drawn view being left when the bar differs", () => {
    const s = setup("#old"); s.controller.leave("view-b", "view-b");
    expect([s.entries, s.journey.visited, s.calls]).toEqual([["#view-b"], ["#view-b"], ["replace #view-b"]]);
  });
  it.each([
    ["undrawn", "#old", "", "view-b"],
    ["stale", "#old", "view-a", "view-b"],
    ["already shown", "#view-b", "view-b", "view-b"],
  ])("does not write a %s view", (_kind, hash, rendered, current) => {
    const s = setup(hash); s.controller.leave(rendered, current);
    expect([s.entries, s.calls]).toEqual([[hash], []]);
  });
});

describe("arrive", () => {
  it("moves the journey to the bar's fragment and calls onChange", () => {
    const s = setup("#a"); s.journey.push("#b"); s.controller.arrive();
    expect([s.journey.current, s.journey.canGoForward, s.calls]).toEqual(["#a", true, ["change"]]);
  });
});

describe("follow", () => {
  it("pushes a new jumpSerial once, even inside the throttle, and not twice", () => {
    const s = setup("#a"); s.controller.push("#b");
    expect(s.controller.follow("#c", 1)).toBeNull();
    expect(s.entries).toEqual(["#a", "#b", "#c"]);
    const calls = [...s.calls];
    expect(s.controller.follow("#c", 1)).toBeNull();
    expect(s.calls).toEqual(calls);
  });
  it("returns the delay inside the interval and writes only after it", () => {
    const s = setup("#a"); s.controller.push("#b");
    s.clock.now = 200;
    expect(s.controller.follow("#c", 0)).toBe(400);
    expect(s.calls).toEqual(["push #b", "change"]);
    s.clock.now = 600;
    expect(s.controller.follow("#c", 0)).toBeNull();
    expect(s.entries).toEqual(["#a", "#c"]);
  });
  it("returns null and writes nothing when the bar already holds the link", () => {
    const s = setup("#a");
    expect(s.controller.follow("#a", 0)).toBeNull();
    expect(s.calls).toEqual([]);
  });
});
