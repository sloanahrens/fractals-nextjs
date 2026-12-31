import { describe, expect, it } from "vitest";

import { flightProblems, type FlightObservations } from "../flightCheck";

const good: FlightObservations = {
  workersStarted: 1,
  opacities: Array(9).fill("1"),
  frames: Array.from({ length: 9 }, (_, i) => `f${i}`),
  errors: [],
  pageBefore: "page-start",
  pageAfterPause: "page-end",
  zoomBefore: "1",
  zoomAfterPause: "2.5",
};
const stepped = ["f0", "f0", "f1", "f1", "f2", "f2", "f3", "f3", "f4"];

describe("flightProblems", () => {
  it("accepts a good flight", () => {
    expect(flightProblems(good)).toEqual([]);
  });

  it("accepts exactly six differing frame pairs", () => {
    const frames = ["f0", "f1", "f2", "f3", "f3", "f3", "f4", "f6", "f7"];
    expect(flightProblems({ ...good, frames })).toEqual([]);
  });

  it.each<[string, Partial<FlightObservations>, string]>([
    ["no worker started", { workersStarted: 0 }, "no flight worker started: workersStarted was 0"],
    ["too few samples", { opacities: good.opacities.slice(0, 8), frames: good.frames.slice(0, 8) }, "the flight did not show: only 8 of 9 samples"],
    ["an opacity that is not 1", { opacities: ["1", "1", "1", "1", "0.5", "1", "1", "1", "1"] }, 'the flight did not show: opacity "0.5" is not "1"'],
    ["too few samples and an opacity that is not 1", { opacities: ["1", "1", "1", "1", "0.5", "1", "1", "1"], frames: good.frames.slice(0, 8) }, 'the flight did not show: only 8 of 9 samples; opacity "0.5" is not "1"'],
    ["stepped or froze instead of flying", { opacities: Array(12).fill("1"), frames: [...stepped, "f5", "f6", "f7"] }, "the flight stepped or froze: only 4 of 8 neighboring frame pairs changed among the first 9 samples"],
    ["errors were seen", { errors: ["TypeError: weakRef is not defined"] }, "errors seen: TypeError: weakRef is not defined"],
    ["the picture jumped back to the start view", { pageAfterPause: "page-start" }, 'the picture jumped back to the start view: page canvas after pause is still "page-start"'],
    ["the flight moved nowhere", { zoomAfterPause: "1" }, 'the flight moved nowhere: zoom after pause is still "1"'],
  ])("names only the problem when %s", (_, change, message) => {
    expect(flightProblems({ ...good, ...change })).toEqual([message]);
  });
});
