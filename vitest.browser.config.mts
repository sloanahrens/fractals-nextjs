import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * The browser tier: a real Chromium flying the deployed page, run by
 * `make flight-check FLIGHT_URL=<url>`; `include` names `tests/browser/**` and
 * nothing `vitest.config.mts` collects.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/browser/**/*.test.ts"],
    // The flight waits up to 30 s to show, then samples.
    testTimeout: 120000,
  },
});
