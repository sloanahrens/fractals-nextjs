// Rows for startBuiltServer and checkExplorerPage on fakes: no process is
// spawned, no port is bound and no real time is waited on.
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
  checkExplorerPage,
  startBuiltServer,
  type BuiltServer,
  type BuiltServerDeps,
  type FetchResponse,
  type ServerChild,
} from "../builtServer";

class FakeChild extends EventEmitter {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  killed: string[] = [];
  exited = false;
  constructor(private readonly exitOnTerm = true) { super(); }
  kill(signal: "SIGTERM" | "SIGKILL"): boolean {
    this.killed.push(signal);
    if (signal === "SIGKILL" || this.exitOnTerm) this.close();
    return true;
  }
  close(): void { this.exited = true; this.emit("close"); }
  fail(error: Error): void { this.exited = true; this.emit("error", error); }
  print(text: string): void { this.stdout.emit("data", Buffer.from(text)); }
}

function page(status: number, body: string): FetchResponse {
  return { status, body: null, text: async () => body };
}
const OK = () => page(200, "<h1>Fractal Explorer</h1>");

interface Harness {
  deps: BuiltServerDeps;
  child: FakeChild;
  spawned: FakeChild[];
  clock: { now: number };
}
function harness(exitOnTerm = true): Harness {
  const clock = { now: 1_000 };
  const child = new FakeChild(exitOnTerm);
  const spawned: FakeChild[] = [];
  const deps: BuiltServerDeps = {
    exists: () => true,
    freePort: async () => 4321,
    spawn: () => {
      spawned.push(child);
      return child as ServerChild;
    },
    fetch: async () => OK(),
    now: () => clock.now,
    sleep: async (ms) => { clock.now += ms; },
  };
  return { deps, child, spawned, clock };
}
async function startError(h: Harness, path = "/srv/server.js", deadlineMs = 100): Promise<Error> {
  try {
    await (await startBuiltServer(path, deadlineMs, h.deps)).stop();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  throw new Error("expected startBuiltServer to reject");
}
function expectStopped(child: FakeChild, killed: string[]): void {
  expect(child.killed).toEqual(killed);
  expect(child.exited).toBe(true);
}
async function started(h: Harness): Promise<BuiltServer> {
  return startBuiltServer("/srv/server.js", 500, h.deps);
}

describe("startBuiltServer", () => {
  it("rejects a missing file naming its path without spawning", async () => {
    const h = harness();
    h.deps.exists = () => false;
    await expect(startBuiltServer("/srv/missing.js", 100, h.deps)).rejects.toThrow(
      "the built server is missing at /srv/missing.js: run `make build` first",
    );
    expect(h.spawned).toHaveLength(0);
  });

  it("rejects a spawn error naming the cause, with the child exited", async () => {
    const h = harness();
    h.deps.fetch = async () => {
      h.child.fail(new Error("spawn EACCES"));
      throw new Error("connection refused");
    };
    const error = await startError(h);
    expect(error.message).toContain("failed to start: spawn EACCES");
    expectStopped(h.child, []);
  });

  it("rejects an early exit naming the cause and carrying the output", async () => {
    const h = harness();
    h.deps.fetch = async () => {
      h.child.print("server: port in use\n");
      h.child.close();
      throw new Error("connection refused");
    };
    const error = await startError(h);
    expect(error.message).toContain("exited before answering");
    expect(error.message).toContain("server: port in use");
    expectStopped(h.child, []);
  });

  it("rejects when the deadline passes, with output, after SIGTERM and SIGKILL", async () => {
    const h = harness(false);
    let printed = false;
    h.deps.fetch = async () => {
      if (!printed) {
        printed = true;
        h.child.print("server: still booting\n");
      }
      throw new Error("connection refused");
    };
    const error = await startError(h);
    expect(error.message).toContain("did not answer http://127.0.0.1:4321/ within 100ms");
    expect(error.message).toContain("server: still booting");
    expectStopped(h.child, ["SIGTERM", "SIGKILL"]);
  });
});

describe("checkExplorerPage", () => {
  it.each([
    [500, "server error", "GET / answered 500, expected 200"],
    [200, "<h1>Something else</h1>", "GET / answered 200 without the Fractal Explorer heading"],
  ])("fails a %i with %j", async (status, body, expected) => {
    const h = harness();
    h.deps.fetch = async () => page(status, body);
    const server = await started(h);
    await expect(checkExplorerPage(server, "/")).rejects.toThrow(expected);
    await server.stop();
  });

  it("passes a 200 with the heading and stops the child", async () => {
    const h = harness();
    const server = await started(h);
    await expect(checkExplorerPage(server, "/")).resolves.toBeUndefined();
    await server.stop();
    expectStopped(h.child, ["SIGTERM"]);
  });

  it("reports a fetch that fails after stop as GET / failed:", async () => {
    const h = harness();
    let down = false;
    h.deps.fetch = async () => {
      if (down) throw new Error("connect ECONNREFUSED");
      return OK();
    };
    const server = await started(h);
    h.child.print("server: stopping\n");
    await server.stop();
    down = true;
    await expect(checkExplorerPage(server, "/")).rejects.toThrow(
      "GET / failed: connect ECONNREFUSED; output:\nserver: stopping",
    );
  });
});
