import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // Node is the default, so the pure math and route suites load no browser
    // and no canvas package; a file that needs a DOM opts in on its first line
    // with `// @vitest-environment happy-dom`. No network either way.
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // The gate runs on the ci-aux runner, which has 4 cores shared by two
    // jobs, so more workers than cores starve the page tests of CPU.
    maxWorkers: 4,
  },
});
