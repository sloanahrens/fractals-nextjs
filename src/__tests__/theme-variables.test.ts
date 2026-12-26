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

const COLOR_KEYS = ["accent", "background", "border", "foreground", "muted"];

/** Every problem with the theme, one message each, naming the variable or key. */
function themeProblems(css: string, config: string, colors: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const roots = css.match(/:root\s*\{[^}]*\}/g) ?? [];
  if (roots.length === 0) {
    problems.push("no :root block found in the stylesheet");
  }
  for (const block of roots) {
    for (const name of block.match(/--[\w-]+(?=\s*:)/g) ?? []) {
      if (!css.includes(`var(${name})`) && !config.includes(`var(${name})`)) {
        problems.push(`${name} is declared in :root but never read as var(${name})`);
      }
    }
  }
  if (/\.dark\b/.test(css)) {
    problems.push("the stylesheet has a .dark rule; the theme has one palette");
  }
  const keys = Object.keys(colors);
  for (const key of keys.filter((name) => !COLOR_KEYS.includes(name))) {
    problems.push(`color key "${key}" is not one of ${COLOR_KEYS.join(", ")}`);
  }
  for (const key of COLOR_KEYS.filter((name) => !keys.includes(name))) {
    problems.push(`color key "${key}" is missing from theme.extend.colors`);
  }
  for (const key of keys) {
    if (colors[key] !== `hsl(var(--${key}))`) {
      problems.push(`color "${key}" is ${JSON.stringify(colors[key])}, not hsl(var(--${key}))`);
    }
  }
  return problems;
}

const css = readFileSync(CSS_PATH, "utf8");
const config = readFileSync(CONFIG_PATH, "utf8");
const colors: Record<string, string> = createRequire(import.meta.url)(CONFIG_PATH).theme.extend.colors;

const DECLARATIONS = "--background: 0 0% 100%; --foreground: 222 84% 5%; --muted: 210 40% 96%; --accent: 210 40% 96%; --border: 214 32% 91%;";
const ROOT = `:root { ${DECLARATIONS} }`;
const CLEAN_COLORS = Object.fromEntries(COLOR_KEYS.map((key) => [key, `hsl(var(--${key}))`]));
// The config text reads every variable the clean fixture declares.
const CLEAN_CONFIG = JSON.stringify(CLEAN_COLORS);

const rows: { name: string; css: string; colors: Record<string, unknown>; want: string[] }[] = [
  { name: "a clean theme", css: ROOT, colors: CLEAN_COLORS, want: [] },
  {
    name: "no :root block",
    css: ".card { color: red; }",
    colors: CLEAN_COLORS,
    want: ["no :root block found in the stylesheet"],
  },
  {
    name: "an unread variable",
    css: `:root { --ghost: 0 0% 50%; ${DECLARATIONS} }`,
    colors: CLEAN_COLORS,
    want: ["--ghost is declared in :root but never read as var(--ghost)"],
  },
  {
    name: "a .dark rule",
    css: `${ROOT}\n.dark { --background: 222 84% 5%; }`,
    colors: CLEAN_COLORS,
    want: ["the stylesheet has a .dark rule; the theme has one palette"],
  },
  {
    name: "a color key the app does not read",
    css: ROOT,
    colors: { ...CLEAN_COLORS, primary: "hsl(var(--primary))" },
    want: ['color key "primary" is not one of accent, background, border, foreground, muted'],
  },
  {
    name: "a color key missing",
    css: ROOT,
    colors: { accent: "hsl(var(--accent))", background: "hsl(var(--background))", foreground: "hsl(var(--foreground))", muted: "hsl(var(--muted))" },
    want: ['color key "border" is missing from theme.extend.colors'],
  },
  {
    name: "a color value that is not hsl(var())",
    css: ROOT,
    colors: { ...CLEAN_COLORS, border: "#ffffff" },
    want: ['color "border" is "#ffffff", not hsl(var(--border))'],
  },
];

describe("themeProblems", () => {
  it.each(rows)("$name", ({ css: fixtureCss, colors: fixtureColors, want }) => {
    expect(themeProblems(fixtureCss, CLEAN_CONFIG, fixtureColors)).toEqual(want);
  });

  it("finds no problem in the repository's globals.css and tailwind.config.js", () => {
    expect(themeProblems(css, config, colors)).toEqual([]);
  });
});
