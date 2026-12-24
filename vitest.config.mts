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
  },
});
