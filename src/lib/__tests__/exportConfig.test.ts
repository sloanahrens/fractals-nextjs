import { describe, expect, it } from "vitest";

import { exportConfig } from "../exportConfig";

const bounds = {
  minReal: -2,
  maxReal: 1,
  minImaginary: -1.5,
  maxImaginary: 1.5,
};
const name = "export-name.png";
const job = { bounds, width: 1600, height: 1200, name };
const settings = {
  maxIterations: 500,
  colorScheme: "classic" as const,
  colorOptions: { reverse: true, shift: 0.25 },
};

describe("exportConfig", () => {
  it("copies the job's frame and the settings, with the trap when one is on", () => {
    expect(exportConfig(job, { ...settings, trap: "circle" })).toStrictEqual({
      bounds,
      maxIterations: 500,
      width: 1600,
      height: 1200,
      colorScheme: "classic",
      colorOptions: { reverse: true, shift: 0.25 },
      trap: "circle",
    });
  });

  it("leaves the trap key out when no trap is on", () => {
    expect(exportConfig(job, { ...settings, trap: null })).toStrictEqual({
      bounds,
      maxIterations: 500,
      width: 1600,
      height: 1200,
      colorScheme: "classic",
      colorOptions: { reverse: true, shift: 0.25 },
    });
  });
});
