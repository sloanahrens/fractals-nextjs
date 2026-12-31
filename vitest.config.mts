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
    // Worker threads run the suite faster than forked processes; isolation stays on.
    pool: "threads",
    // The ci-aux runner's 4 cores are shared by two jobs, so each unit run
    // takes 2 workers and the two together stay within the cores.
    maxWorkers: 2,
    // The per-test line of the unit suite; never raise it to land a change.
    testTimeout: 2500,
  },
});
