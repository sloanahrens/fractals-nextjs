/** A failed next build reports the machine it ran on and keeps its status. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const DOCKERFILE = fileURLToPath(new URL("../../Dockerfile", import.meta.url));

/** The one RUN line of the build, or null when there is none. */
function buildLine(text: string): string | null {
  const lines = text.split("\n").filter((line) => line.startsWith("RUN npm run build"));
  return lines.length === 1 ? lines[0].trimEnd() : null;
}

/** True when the build line reports the machine and keeps the build's own status. */
function isInstrumented(line: string | null): boolean {
  if (line === null) return false;
  return line.includes("uname -m") && line.endsWith("exit $status; }");
}

describe("Dockerfile build line", () => {
  it.each([
    ["ok", 'RUN npm run build || { status=$?; uname -m; nproc; exit $status; }', true],
    ["no uname -m", 'RUN npm run build || { status=$?; nproc; exit $status; }', false],
    ["no exit", 'RUN npm run build || { status=$?; uname -m; }', false],
    ["plain", "RUN npm run build", false],
    ["missing", null, false],
  ])("%s: %s", (_name, line, ok) => {
    expect(isInstrumented(line)).toBe(ok);
  });

  it("the Dockerfile's build line reports the machine and keeps the build's status", () => {
    const text = readFileSync(DOCKERFILE, "utf8");
    expect(isInstrumented(buildLine(text))).toBe(true);
  });
});
