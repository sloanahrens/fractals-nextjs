/** Flight-check commit status: a staging commit that already passed is skipped. */

/** The commit status context the flight check reads and writes. */
export const FLIGHT_STATUS_CONTEXT = "flight-check/staging";

/** The part of `fetch` this module calls, so a test can pass a small fake. */
export type FlightFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * True only when `GET <api>/commits/<commit>/statuses?limit=50&page=1` answers
 * 200 with a `flight-check/staging` success entry. Any other answer, a 500, a
 * malformed body or a rejected fetch is false, so the check runs.
 */
export async function alreadyPassed(api: string, token: string, commit: string, fetchFn: FlightFetch = fetch): Promise<boolean> {
  try {
    const base = api.replace(/\/+$/, "");
    const response = await fetchFn(
      `${base}/commits/${encodeURIComponent(commit)}/statuses?limit=50&page=1`,
      { method: "GET", headers: { Authorization: `token ${token}` } });
    if (response.status !== 200) return false;
    const statuses: unknown = await response.json();
    if (!Array.isArray(statuses)) return false;
    return statuses.some((entry: unknown) =>
      typeof entry === "object" && entry !== null &&
      (entry as { context?: unknown }).context === FLIGHT_STATUS_CONTEXT &&
      (entry as { status?: unknown }).status === "success");
  } catch {
    return false;
  }
}

/**
 * Post `{"state":"success","context":"flight-check/staging"}` for `commit`.
 * A failed write is printed without the token and never thrown: the flight
 * passed, and only the next run pays for the missing status.
 */
export async function recordPass(api: string, token: string, commit: string, fetchFn: FlightFetch = fetch): Promise<void> {
  try {
    const base = api.replace(/\/+$/, "");
    const response = await fetchFn(
      `${base}/commits/${encodeURIComponent(commit)}/statuses`,
      {
        method: "POST",
        headers: { Authorization: `token ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ state: "success", context: FLIGHT_STATUS_CONTEXT }),
      });
    if (!response.ok) {
      console.error(`flight-check: could not record the pass for ${commit}: HTTP ${response.status}`);
    }
  } catch {
    console.error(`flight-check: could not record the pass for ${commit}: request failed`);
  }
}
