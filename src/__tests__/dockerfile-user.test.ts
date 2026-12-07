/**
 * The image's last USER is a number above 0
 *
 * The apps tenant runs pods with runAsNonRoot, and the kubelet cannot prove a
 * user given by name is not root, so a Dockerfile whose last USER is a name (or
 * 0) is refused at start. This reads the Dockerfile as text and builds no image.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// `import.meta.url` is this file: src/__tests__/, so ".." twice is the root.
const DOCKERFILE = fileURLToPath(new URL("../../Dockerfile", import.meta.url));

/** The argument of the last USER instruction, or null when there is none. */
function lastUserArg(text: string): string | null {
  let arg: string | null = null;
  for (const line of text.split("\n")) {
    const match = /^\s*USER\s+(\S+)\s*$/.exec(line);
    if (match) arg = match[1];
  }
  return arg;
}

/** True only for a numeric uid above 0, with an optional numeric gid after a colon. */
function isNumericNonRootUser(arg: string | null): boolean {
  if (arg === null) return false;
  const match = /^(\d+)(?::\d+)?$/.exec(arg);
  return match !== null && Number(match[1]) > 0;
}

describe("Dockerfile last USER", () => {
  it.each([
    ["nextjs", false],
    ["0", false],
    ["0:0", false],
    ["1001", true],
    ["1001:1001", true],
  ])("USER %s is numeric and non-root: %s", (arg, ok) => {
    expect(isNumericNonRootUser(arg)).toBe(ok);
  });

  it("the Dockerfile's last USER is a numeric non-root uid", () => {
    const text = readFileSync(DOCKERFILE, "utf8");
    expect(isNumericNonRootUser(lastUserArg(text))).toBe(true);
  });
});
