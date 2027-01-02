import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * The built-server smoke tier: `make smoke-built` starts the standalone server
 * `next build` writes and asks it for the explorer page. `include` names
 * `tests/smoke/**` and nothing the unit config (`src/**`) or the integration
 * config (`tests/integration/**`) collects.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/smoke/**/*.test.ts"],
    // Starting a production server and rendering two pages is slower than the
    // unit suite's per-test budget.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
