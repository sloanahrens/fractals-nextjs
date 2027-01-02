/**
 * The built standalone server answers the explorer page.
 *
 * `make gate` builds the app and runs the unit suite, but neither asks the
 * server production runs for a page. This file starts the server `next build`
 * writes under .next/standalone -- the one the Dockerfile's CMD runs -- with
 * `startBuiltServer`, asks it for the home page and a shared view link with
 * `checkExplorerPage`, and stops it in `afterAll` whether the run passed or
 * failed. A missing build fails with the command that makes it, never a skip.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, beforeAll, describe, it } from "vitest";

import { checkExplorerPage, startBuiltServer, type BuiltServer } from "@/lib/builtServer";

// This file is tests/smoke/built-server.test.ts, so ".." twice is the root.
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SERVER = join(ROOT, ".next/standalone/server.js");
// Below the 60 s hook timeout, so a slow start still reports its output.
const START_DEADLINE_MS = 30_000;
const PATHS = ["/", "/?v=1&f=julia&k=Dendrite&x=-0.5&y=0.25&z=400"];

let server: BuiltServer | undefined;

beforeAll(async () => {
  try {
    server = await startBuiltServer(SERVER, START_DEADLINE_MS);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (!existsSync(SERVER)) throw new Error(`${reason}: run \`make build\` first`);
    throw error;
  }
});

afterAll(async () => {
  await server?.stop();
});

describe("the built standalone server", () => {
  it.each(PATHS)("answers %s with 200 and the Fractal Explorer heading", async (path) => {
    if (server === undefined) throw new Error("the built server did not start");
    await checkExplorerPage(server, path);
  });
});
