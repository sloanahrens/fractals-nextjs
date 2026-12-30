/**
 * The unit run's worker pool: 2 workers per run, on the ci-aux runner's
 * 4 cores shared by two jobs
 */
import { describe, expect, it } from "vitest";

// tsconfig does not enable allowImportingTsExtensions, so the config's `.mts`
// path is imported dynamically by URL instead of as a static specifier.
async function loadConfig(): Promise<{
  test?: { maxWorkers?: number; testTimeout?: number };
}> {
  const url = new URL("../../vitest.config.mts", import.meta.url).href;
  return (await import(url)).default;
}

describe("the unit test worker pool", () => {
  it("caps each run at 2 workers on the 4-core runner shared by two jobs", async () => {
    const config = await loadConfig();

    expect(config.test?.maxWorkers).toBe(2);
  });
});

describe("the unit test per-test line", () => {
  it("sets the per-test timeout to 2500 ms", async () => {
    const config = await loadConfig();

    expect(config.test?.testTimeout).toBe(2500);
  });
});
