import { afterEach, describe, expect, it, vi } from "vitest";
import { alreadyPassed, recordPass } from "../flightCheckRecord";

const API = "https://api.example.test/api/v1";
const FAKE_TOKEN = "placeholder-flight-token";
const COMMIT = "abc1234";
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
type Call = { url: string; init: RequestInit };
const recorder = (status: number | null, body?: unknown) => {
  const calls: Call[] = [];
  const fetchFn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return status === null ? new Response(null, { status: 201 }) : json(status, body);
  };
  return { calls, fetchFn };
};

afterEach(() => { vi.restoreAllMocks(); });

describe("alreadyPassed", () => {
  it("reports a flight-check/staging success as passed", async () => {
    const { calls, fetchFn } = recorder(200, [{ context: "flight-check/staging", status: "success" }]);
    expect(await alreadyPassed(API, FAKE_TOKEN, COMMIT, fetchFn)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${API}/commits/${COMMIT}/statuses?limit=50&page=1`);
    expect(calls[0].init.method).toBe("GET");
    expect(calls[0].init.headers).toEqual({ Authorization: `token ${FAKE_TOKEN}` });
  });
  it.each<[string, () => Promise<Response>]>([
    ["no statuses", async () => json(200, [])],
    ["a failure status", async () => json(200, [{ context: "flight-check/staging", status: "failure" }])],
    ["another context", async () => json(200, [{ context: "other/check", status: "success" }])],
    ["a 500", async () => json(500, [{ context: "flight-check/staging", status: "success" }])],
    ["a malformed body", async () => new Response("not json", { status: 200 })],
  ])("reports not passed for %s", async (_, answer) => {
    expect(await alreadyPassed(API, FAKE_TOKEN, COMMIT, answer)).toBe(false);
  });
  it("reports not passed for a rejected fetch and prints no token", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await alreadyPassed(API, FAKE_TOKEN, COMMIT, async () => { throw new Error(`failed ${FAKE_TOKEN}`); })).toBe(false);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(FAKE_TOKEN);
  });
});
describe("recordPass", () => {
  it("posts success with the flight-check/staging context", async () => {
    const { calls, fetchFn } = recorder(null);
    await recordPass(API, FAKE_TOKEN, COMMIT, fetchFn);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${API}/statuses/${COMMIT}`);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.headers).toEqual({
      Authorization: `token ${FAKE_TOKEN}`,
      "Content-Type": "application/json",
    });
    expect(calls[0].init.body).toBe('{"state":"success","context":"flight-check/staging"}');
  });
  it.each<[string, () => Promise<Response>]>([
    ["an HTTP 500", async () => new Response(null, { status: 500 })],
    ["a rejected request", async () => { throw new Error(`failed with ${FAKE_TOKEN}`); }],
  ])("prints a failed write (%s) without the token and does not throw", async (_, answer) => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(recordPass(API, FAKE_TOKEN, COMMIT, answer)).resolves.toBeUndefined();
    expect(JSON.stringify(errorLog.mock.calls)).toContain("flight-check:");
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(FAKE_TOKEN);
  });
});
