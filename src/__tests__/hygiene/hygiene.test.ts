/**
 * Unit tests for the scanner's pieces: hashing, the two data-file parsers and
 * the root finder. They work on in-memory text and a temporary directory and
 * never run git; the tests that scan a file set, and the one that needs git,
 * live in tree.test.ts.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  type AllowEntry,
  BINARY_FILE_RULE,
  BLOCKED_WORD_RULE,
  DefaultRules,
  EMAIL_RULE,
  type FileSystem,
  HOME_PATH_RULE,
  HashLine,
  HashWord,
  LoadAllow,
  LoadBlocked,
  MASKED_WORD,
  Scan,
  ValidateAllow,
  findRepoRoot,
  memoryFileSystem,
  nodeFileSystem,
} from "./hygiene";

/** Joins word pieces, so a planted word is not spelled in the source. */
function words(...parts: string[]): string {
  return parts.join("");
}

/** The word the path tests plant, assembled at run time only. */
function plantedWord(): string {
  return words("ze", "bra");
}

/** A line with a home path, assembled at run time so the source holds none. */
function homeLine(): string {
  return "see /" + words("Us", "ers") + "/alice/x";
}

/** A line with an address, assembled at run time so the source holds none. */
function addressLine(): string {
  return "mail dev" + "@" + "acme.io";
}

/** The message a call throws, or "" when it returns. */
function thrownMessage(call: () => unknown): string {
  try {
    call();
    return "";
  } catch (error) {
    return (error as Error).message;
  }
}

describe("hygiene", () => {
  it("hashes a word lower-cased", () => {
    expect(HashWord("ZeBra")).toBe(HashWord(words("ze", "bra")));
    expect(HashWord("zebra")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes a line as it is, terminator excluded", () => {
    expect(HashLine("a b")).toBe(HashLine("a b"));
    expect(HashLine("a b")).not.toBe(HashLine("a  b"));
  });

  it("loads digests and ignores comments and blank lines", () => {
    const digest = HashWord("zebra");
    const blocked = LoadBlocked(
      ["# a comment", "", "  " + digest + "  "].join("\n"),
    );
    expect(blocked).toEqual(new Set([digest]));
  });

  it("refuses a blocked line that is not a lower-case digest", () => {
    expect(() => LoadBlocked("zebra")).toThrow();
    expect(() => LoadBlocked(HashWord("zebra").toUpperCase())).toThrow();
  });

  it("loads the four allow columns", () => {
    const entries = LoadAllow(
      ["# path\trule\thash\treason", "a.ts\temail\tdeadbeef\ta reason", ""].join(
        "\n",
      ),
    );
    expect(entries).toEqual([
      { path: "a.ts", rule: "email", lineHash: "deadbeef", reason: "a reason" },
    ]);
  });

  it("refuses an allow row without four columns", () => {
    expect(() => LoadAllow("a.ts\temail\tdeadbeef")).toThrow();
  });

  it("finds the root by package.json, not by a .git directory", () => {
    const sandbox = mkdtempSync(join(tmpdir(), "hygiene-root-"));
    try {
      const nested = join(sandbox, "a", "b");
      mkdirSync(nested, { recursive: true });
      writeFileSync(join(sandbox, "package.json"), "{}\n");
      expect(findRepoRoot(nested)).toBe(sandbox);
    } finally {
      rmSync(sandbox, { recursive: true, force: true });
    }
  });

  it("refuses an unsafe path before reading it", () => {
    const fsys = memoryFileSystem({});
    expect(() =>
      Scan(fsys, ["../secret"], DefaultRules(), new Set()),
    ).toThrow(/parent segment/);
    expect(() =>
      Scan(fsys, ["/etc/passwd"], DefaultRules(), new Set()),
    ).toThrow(/absolute/);
  });

  it("fails when a listed file cannot be read", () => {
    expect(() =>
      Scan(memoryFileSystem({}), ["missing.txt"], DefaultRules(), new Set()),
    ).toThrow(/cannot read/);
  });

  it("refuses a tree with no package.json above it", () => {
    const sandbox = mkdtempSync(join(tmpdir(), "hygiene-root-"));
    try {
      expect(() => findRepoRoot(sandbox)).toThrow();
    } finally {
      rmSync(sandbox, { recursive: true, force: true });
    }
  });

  it("finds a blocked word in a tracked path's own name, once per path", () => {
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const notes = "docs/" + word + "-notes.md";
    const readme = "crew/" + word + "/readme.md";
    const fsys = memoryFileSystem({
      [notes]: "clean\n",
      [readme]: "clean\n",
      "docs/plain.md": "clean\n",
    });
    const paths = [notes, readme, "docs/plain.md"];

    const findings = Scan(fsys, paths, DefaultRules(), blocked);

    expect(findings).toEqual([
      { path: "crew/" + MASKED_WORD + "/readme.md", line: 0, rule: BLOCKED_WORD_RULE },
      { path: "docs/" + MASKED_WORD + "-notes.md", line: 0, rule: BLOCKED_WORD_RULE },
    ]);
    // The printed path masks the word; the word itself never reaches a report.
    expect(JSON.stringify(findings)).not.toContain(word);
  });

  it("matches a path word case-insensitively and whole-word only", () => {
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const fires = (path: string) =>
      Scan(memoryFileSystem({ [path]: "clean\n" }), [path], DefaultRules(), blocked)
        .length;

    expect(fires("docs/" + word.toUpperCase() + ".md")).toBe(1);
    expect(fires("docs/" + word + "2x.md")).toBe(0);
    expect(fires("docs/x" + word + ".md")).toBe(0);
  });

  it("does not let an allow row excuse a blocked word in a path", () => {
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const notes = "docs/" + word + "-notes.md";
    const fsys = memoryFileSystem({ [notes]: "clean\n" });
    const allow: AllowEntry = {
      path: notes,
      rule: BLOCKED_WORD_RULE,
      lineHash: HashLine("clean"),
      reason: "an attempt to excuse the path by a line row",
    };

    expect(Scan(fsys, [notes], DefaultRules(), blocked, [allow])).toEqual([
      { path: "docs/" + MASKED_WORD + "-notes.md", line: 0, rule: BLOCKED_WORD_RULE },
    ]);
  });

  it("prints the masked path on every content finding of such a file", () => {
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const notes = "docs/" + word + "-notes.md";
    const masked = "docs/" + MASKED_WORD + "-notes.md";
    const fsys = memoryFileSystem({
      [notes]: [homeLine(), addressLine(), "the " + word + " line"].join("\n"),
    });

    const findings = Scan(fsys, [notes], DefaultRules(), blocked);

    expect(findings).toEqual([
      { path: masked, line: 0, rule: BLOCKED_WORD_RULE },
      { path: masked, line: 1, rule: HOME_PATH_RULE },
      { path: masked, line: 2, rule: EMAIL_RULE },
      { path: masked, line: 3, rule: BLOCKED_WORD_RULE },
    ]);
    expect(JSON.stringify(findings)).not.toContain(word);
  });

  it("prints the masked path on the binary finding of such a file", () => {
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const notes = "docs/" + word + "-notes.md";
    const fsys = memoryFileSystem({ [notes]: Buffer.from("a\0b", "utf8") });

    const findings = Scan(fsys, [notes], DefaultRules(), blocked);

    expect(findings).toEqual([
      { path: "docs/" + MASKED_WORD + "-notes.md", line: 0, rule: BLOCKED_WORD_RULE },
      { path: "docs/" + MASKED_WORD + "-notes.md", line: 1, rule: BINARY_FILE_RULE },
    ]);
    expect(JSON.stringify(findings)).not.toContain(word);
  });

  it("names the masked path, not the word, when a blocked-word file cannot be read", () => {
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const notes = "docs/" + word + "-notes.md";

    const message = thrownMessage(() =>
      Scan(memoryFileSystem({}), [notes], DefaultRules(), blocked),
    );

    expect(message).toBe(
      "cannot read a tracked file: docs/" + MASKED_WORD + "-notes.md",
    );
    expect(message).not.toContain(word);
  });

  it("matches an allow row on the real path of a masked-name file", () => {
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const notes = "docs/" + word + "-notes.md";
    const fsys = memoryFileSystem({ [notes]: homeLine() + "\n" });
    const allow: AllowEntry = {
      path: notes,
      rule: HOME_PATH_RULE,
      lineHash: HashLine(homeLine()),
      reason: "an excused home path in a file whose name is masked",
    };

    expect(Scan(fsys, [notes], DefaultRules(), blocked, [allow])).toEqual([
      { path: "docs/" + MASKED_WORD + "-notes.md", line: 0, rule: BLOCKED_WORD_RULE },
    ]);
  });

  it("gives the same findings when one planted set is scanned twice", () => {
    // The second scan reads every word's digest from the memo the first scan
    // filled; the findings must not change between the two.
    const word = plantedWord();
    const blocked = new Set([HashWord(word)]);
    const notes = "docs/" + word + "-notes.md";
    const fsys = memoryFileSystem({
      "a.txt": ["clean", "the " + word + " line", word + " and " + word].join("\n"),
      "b.txt": homeLine() + "\n" + addressLine(),
      "c.bin": Buffer.from([0, 1]),
      [notes]: "clean\n",
    });
    const paths = ["a.txt", "b.txt", "c.bin", notes];
    const expected = [
      { path: "a.txt", line: 2, rule: BLOCKED_WORD_RULE },
      { path: "a.txt", line: 3, rule: BLOCKED_WORD_RULE },
      { path: "b.txt", line: 1, rule: HOME_PATH_RULE },
      { path: "b.txt", line: 2, rule: EMAIL_RULE },
      { path: "c.bin", line: 1, rule: BINARY_FILE_RULE },
      { path: "docs/" + MASKED_WORD + "-notes.md", line: 0, rule: BLOCKED_WORD_RULE },
    ];

    const first = Scan(fsys, paths, DefaultRules(), blocked);
    const second = Scan(fsys, paths, DefaultRules(), blocked);

    expect(first).toEqual(expected);
    expect(second).toEqual(first);
  });

  it("judges a binary from its head without a full read", () => {
    const base = memoryFileSystem({ "b.bin": Buffer.from("a\0b", "utf8") });
    const calls: string[] = [];
    const fsys: FileSystem = {
      readFile: (p) => (calls.push("readFile:" + p), base.readFile(p)),
      readHead: (p, n) => (calls.push("readHead:" + p), base.readHead(p, n)),
    };
    const row: AllowEntry = { path: "b.bin", rule: BINARY_FILE_RULE, lineHash: "", reason: "r" };
    expect(Scan(fsys, ["b.bin"], DefaultRules(), new Set())).toEqual([
      { path: "b.bin", line: 1, rule: BINARY_FILE_RULE },
    ]);
    expect(() => ValidateAllow([row], fsys, ["b.bin"], DefaultRules(), new Set())).not.toThrow();
    expect(calls).toEqual(Array(2).fill("readHead:b.bin"));
  });

  it("treats a NUL after the head as a binary file", () => {
    const bytes = Buffer.alloc(8200, 0x61);
    bytes[8196] = 0;
    const fsys = memoryFileSystem({ "late.bin": bytes });
    expect(Scan(fsys, ["late.bin"], DefaultRules(), new Set())).toEqual([
      { path: "late.bin", line: 1, rule: BINARY_FILE_RULE },
    ]);
  });

  it("reports a blocked word on a line after the head", () => {
    const word = plantedWord();
    const fsys = memoryFileSystem({ "late.txt": "x".repeat(8192) + "\n" + word });
    expect(
      Scan(fsys, ["late.txt"], DefaultRules(), new Set([HashWord(word)])),
    ).toEqual([{ path: "late.txt", line: 2, rule: BLOCKED_WORD_RULE }]);
  });

  it("reads the first bytes of a longer file and all of a shorter one", () => {
    const sandbox = mkdtempSync(join(tmpdir(), "hygiene-head-"));
    try {
      writeFileSync(join(sandbox, "long.txt"), "abcdefghij");
      writeFileSync(join(sandbox, "short.txt"), "abc");
      const fsys = nodeFileSystem(sandbox);
      expect(fsys.readHead("long.txt", 4).toString("utf8")).toBe("abcd");
      expect(fsys.readHead("short.txt", 4).toString("utf8")).toBe("abc");
    } finally {
      rmSync(sandbox, { recursive: true, force: true });
    }
  });

  it("names the masked path when reading the head fails", () => {
    const word = plantedWord();
    const notes = "docs/" + word + "-notes.md";
    const fsys: FileSystem = {
      readFile: () => Buffer.from("clean\n", "utf8"),
      readHead: () => { throw new Error("head read failed"); },
    };
    const message = thrownMessage(() =>
      Scan(fsys, [notes], DefaultRules(), new Set([HashWord(word)])),
    );
    expect(message).toBe("cannot read a tracked file: docs/" + MASKED_WORD + "-notes.md");
  });
});
