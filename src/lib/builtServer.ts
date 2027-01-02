// Starts a built server on a free local port and checks the page it serves.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";

const HEADING = /<h1[^>]*>\s*Fractal Explorer\s*<\/h1>/;
const POLL_MS = 25;
const STOP_GRACE_MS = 5_000;
// The page check runs after the start deadline, so it bounds its own request.
const REQUEST_TIMEOUT_MS = 15_000;

export interface FetchResponse {
  status: number;
  body: { cancel(): Promise<void> } | null;
  text(): Promise<string>;
}
export type BuiltServerFetch = (url: string, timeoutMs: number) => Promise<FetchResponse>;
export interface ServerChild {
  stdout: { on(event: "data", listener: (chunk: { toString(): string }) => void): unknown } | null;
  stderr: { on(event: "data", listener: (chunk: { toString(): string }) => void): unknown } | null;
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  kill(signal: "SIGTERM" | "SIGKILL"): boolean;
}
export interface BuiltServerDeps {
  exists(path: string): boolean;
  freePort(): Promise<number>;
  spawn(
    command: string,
    args: string[],
    options: { env: NodeJS.ProcessEnv; stdio: ["ignore", "pipe", "pipe"] },
  ): ServerChild;
  fetch: BuiltServerFetch;
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}
export interface BuiltServer {
  baseUrl: string;
  /** Everything printed so far. */
  output(): string;
  stop(): Promise<void>;
  /** The fetch that started this server, shared with its page check. */
  fetch: BuiltServerFetch;
}

function realSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}
function probePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close((error) => {
        if (error || address === null || typeof address === "string")
          return reject(error ?? new Error(`the port probe bound no port: ${String(address)}`));
        resolve(address.port);
      });
    });
  });
}
const realDeps: BuiltServerDeps = {
  exists: (path) => existsSync(path),
  freePort: probePort,
  spawn: (command, args, options) => spawn(command, args, options) as ServerChild,
  fetch: (url, timeoutMs) => fetch(url, { signal: AbortSignal.timeout(timeoutMs) }),
  now: () => Date.now(),
  sleep: realSleep,
};

/** Start `serverPath` and wait for its first answer within one total deadline. */
export async function startBuiltServer(
  serverPath: string,
  deadlineMs: number,
  deps: BuiltServerDeps = realDeps,
): Promise<BuiltServer> {
  if (!deps.exists(serverPath))
    throw new Error(`the built server is missing at ${serverPath}: run \`make build\` first`);
  const port = await deps.freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = deps.now() + deadlineMs;
  const child = deps.spawn(process.execPath, [serverPath], {
    env: { ...process.env, PORT: String(port), HOSTNAME: "127.0.0.1", NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout?.on("data", (chunk) => (output += chunk.toString()));
  child.stderr?.on("data", (chunk) => (output += chunk.toString()));
  let exited = false;
  let exitCause = "the built server exited before answering";
  let resolveExit = () => {};
  const exit = new Promise<void>((resolve) => (resolveExit = resolve));
  const settle = () => { exited = true; resolveExit(); };
  child.on("error", (error) => {
    output += `${error.message}\n`;
    exitCause = `the built server failed to start: ${error.message}`;
    settle();
  });
  child.on("close", () => settle());
  const stop = async (): Promise<void> => {
    if (exited) return;
    child.kill("SIGTERM");
    const grace = new AbortController();
    await Promise.race([exit, deps.sleep(STOP_GRACE_MS, grace.signal)]);
    grace.abort();
    if (exited) return;
    child.kill("SIGKILL");
    await exit;
  };
  const fail = async (reason: string): Promise<never> => {
    await stop();
    throw new Error(reason);
  };
  const withOutput = (why: string) => `${why}; output:\n${output}`;
  for (;;) {
    if (exited) return fail(withOutput(exitCause));
    const remaining = deadline - deps.now();
    if (remaining <= 0)
      return fail(withOutput(`the built server did not answer ${baseUrl}/ within ${deadlineMs}ms`));
    try {
      const response = await deps.fetch(`${baseUrl}/`, remaining);
      await response.body?.cancel();
      return { baseUrl, output: () => output, stop, fetch: deps.fetch };
    } catch {
      if (exited) return fail(withOutput(exitCause));
      if (deps.now() >= deadline)
        return fail(withOutput(`the built server did not answer ${baseUrl}/ within ${deadlineMs}ms`));
      await deps.sleep(Math.min(POLL_MS, deadline - deps.now()));
    }
  }
}
/** GET `path`; fail unless it answers 200 and holds the Fractal Explorer heading. */
export async function checkExplorerPage(server: BuiltServer, path: string): Promise<void> {
  let response: FetchResponse;
  try {
    response = await server.fetch(`${server.baseUrl}${path}`, REQUEST_TIMEOUT_MS);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`GET ${path} failed: ${reason}; output:\n${server.output()}`);
  }
  const body = await response.text();
  if (response.status !== 200 || !HEADING.test(body)) {
    const why =
      response.status !== 200
        ? `answered ${response.status}, expected 200`
        : "answered 200 without the Fractal Explorer heading";
    throw new Error(`GET ${path} ${why}; output:\n${server.output()}`);
  }
}
