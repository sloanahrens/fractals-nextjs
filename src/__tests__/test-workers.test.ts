/**
 * The unit run's worker pool: 2 workers per run, on the ci-aux runner's
 * 4 cores shared by two jobs
 */
import { describe, expect, it } from "vitest";

// tsconfig does not enable allowImportingTsExtensions, so the config's `.mts`
// path is imported dynamically by URL instead of as a static specifier.
async function loadConfig(): Promise<{
  test?: {
    pool?: string;
    isolate?: boolean;
    maxWorkers?: number;
    testTimeout?: number;
  };
}> {
  const url = new URL("../../vitest.config.mts", import.meta.url).href;
  return (await import(url)).default;
}

describe("the unit test run", () => {
  it("caps each run at 2 workers on the 4-core runner shared by two jobs", async () => {
    const config = await loadConfig();

    expect(config.test?.maxWorkers).toBe(2);
  });

  it("sets testTimeout to 2.5 s", async () => {
    const config = await loadConfig();

    expect(config.test?.testTimeout).toBe(2500);
  });

  it("runs the suite in the default pool with isolation left on", async () => {
    const config = await loadConfig();

    expect(config.test?.pool).toBeUndefined();
    expect(config.test?.isolate).not.toBe(false);
  });
});
