/**
 * The unit run's worker pool: no more workers than the ci-aux runner's cores
 */
import { describe, expect, it } from "vitest";

// tsconfig does not enable allowImportingTsExtensions, so the config's `.mts`
// path is imported dynamically by URL instead of as a static specifier.
async function loadConfig(): Promise<{ test?: { maxWorkers?: number } }> {
  const url = new URL("../../vitest.config.mts", import.meta.url).href;
  return (await import(url)).default;
}

describe("the unit test worker pool", () => {
  it("caps workers at the ci-aux runner's 4 cores", async () => {
    const config = await loadConfig();

    expect(config.test?.maxWorkers).toBe(4);
  });
});
