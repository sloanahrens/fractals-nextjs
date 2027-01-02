import { describe, expect, it } from "vitest";
import { seededRng } from "../seededRng";

const draws = (seed: number, n = 20) =>
  Array.from({ length: n }, seededRng(seed));

describe("seededRng", () => {
  it("gives the same sequence twice for one seed", () => {
    expect(draws(4294967295)).toEqual(draws(4294967295));
  });
  it("gives different sequences for two seeds", () => {
    expect(draws(1)).not.toEqual(draws(2));
  });
  it("keeps every draw in [0, 1)", () => {
    for (const value of draws(7, 1000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
