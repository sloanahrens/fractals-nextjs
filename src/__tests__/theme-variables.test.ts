/**
 * The theme's colors: every `:root` variable in globals.css is read, there is
 * no `.dark` rule, and the config offers the five colors the app uses.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const CSS_PATH = fileURLToPath(new URL("../app/globals.css", import.meta.url));
const CONFIG_PATH = fileURLToPath(new URL("../../tailwind.config.js", import.meta.url));

const css = readFileSync(CSS_PATH, "utf8");
const sources = [css, readFileSync(CONFIG_PATH, "utf8")];
const colors: Record<string, string> = createRequire(import.meta.url)(CONFIG_PATH).theme.extend.colors;

const declared: string[] = [];
for (const block of css.match(/:root\s*\{[^}]*\}/g) ?? []) {
  declared.push(...(block.match(/--[\w-]+(?=\s*:)/g) ?? []));
}

describe("the theme variables", () => {
  it("reads every custom property a :root block declares", () => {
    expect(declared).toContain("--background");
    expect(declared.filter((name) => !sources.some((text) => text.includes(`var(${name})`)))).toEqual([]);
  });

  it("holds no .dark rule", () => {
    expect(css).not.toMatch(/\.dark\b/);
  });

  it("offers exactly the five color keys the app reads", () => {
    expect(Object.keys(colors).sort()).toEqual(["accent", "background", "border", "foreground", "muted"]);
  });

  it("maps each color key to a single hsl(var()) of its own variable", () => {
    for (const key of Object.keys(colors)) {
      expect(colors[key], key).toBe(`hsl(var(--${key}))`);
    }
  });
});
