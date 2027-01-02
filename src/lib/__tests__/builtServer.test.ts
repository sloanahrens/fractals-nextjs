// Rows for startBuiltServer and checkExplorerPage, each against a stub script
// under stubServers/; every row proves no stub process is left running.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { checkExplorerPage, startBuiltServer, type BuiltServer } from "../builtServer";

const STUBS = fileURLToPath(new URL("./stubServers/", import.meta.url));
const servers: BuiltServer[] = [];
/** Read a stub so the script is a declared test input, and return its path. */
function stub(name: string): string {
  readFileSync(join(STUBS, name), "utf8");
  return join(STUBS, name);
}
/** Fail unless the stub's pid (its output is complete) is gone. */
function expectGone(output: string): void {
  const match = /pid=(\d+)/.exec(output);
  if (match === null) throw new Error(`the stub printed no pid:\n${output}`);
  const pid = Number(match[1]);
  expect(() => process.kill(pid, 0), `pid ${pid} still runs`).toThrow();
}
/** The error a rejected start gave; a server that wrongly started is stopped. */
async function startFailure(path: string, deadlineMs: number): Promise<Error> {
  try {
    await (await startBuiltServer(path, deadlineMs)).stop();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  throw new Error("expected startBuiltServer to reject");
}
async function started(name: string): Promise<BuiltServer> {
  const server = await startBuiltServer(stub(name), 1_500);
  servers.push(server);
  return server;
}
afterEach(async () => {
  for (const server of servers.splice(0)) {
    await server.stop();
    expectGone(server.output());
  }
});
describe("startBuiltServer", () => {
  it("rejects naming the missing file", async () => {
    const missing = join(STUBS, "no-such-server.mjs");
    await expect(startBuiltServer(missing, 500)).rejects.toThrow(`the built server is missing at ${missing}`);
  });
  it.each([
    ["exit-before-answer.mjs", "exited before answering", "stub: exiting before answering", 1_000],
    ["never-listens.mjs", "did not answer", "stub: never listens", 250],
  ] as const)("rejects %s naming the cause and output", async (script, cause, marker, deadline) => {
    const began = Date.now();
    const error = await startFailure(stub(script), deadline);
    expect(Date.now() - began).toBeLessThan(1_500);
    expect(error.message).toContain(cause);
    expect(error.message).toContain(marker);
    expectGone(error.message);
  });
});
describe("checkExplorerPage", () => {
  it.each([
    ["/fails", "answered 500"],
    ["/no-heading", "without the Fractal Explorer heading"],
  ])("rejects %s with %s", async (path, reason) => {
    const server = await started("answers.mjs");
    await expect(checkExplorerPage(server, path)).rejects.toThrow(reason);
  });
  it("passes a 200 with the heading", async () => {
    const server = await started("answers.mjs");
    await checkExplorerPage(server, "/");
  });
  it("rejects when no server answers", async () => {
    const server = await started("answers.mjs");
    await server.stop();
    await expect(checkExplorerPage(server, "/")).rejects.toThrow("failed");
  });
});
