/**
 * What a browser saw during one flight, and the rules that say whether it
 * really flew. Pure: no DOM, timers or I/O; the driver is elsewhere.
 */

/**
 * The observations a browser driver collects: how many flight workers started;
 * the flight canvas's opacity and a fingerprint of its pixels at each sample
 * (same length); the console and page errors seen; fingerprints of the page
 * canvas before the flight and just after the pause; and the address bar's zoom
 * at those two moments.
 */
export interface FlightObservations {
  workersStarted: number;
  opacities: string[];
  frames: string[];
  errors: string[];
  pageBefore: string;
  pageAfterPause: string;
  zoomBefore: string;
  zoomAfterPause: string;
}

const MIN_SAMPLES = 9;
const MIN_DIFFERING = 6;

/**
 * One message per broken rule, naming the value seen; empty when the flight
 * flew. A flight that cannot start falls back to stepping, which still changes
 * the picture, so the frame pairs must differ and the flight must be opaque.
 */
export function flightProblems(seen: FlightObservations): string[] {
  const problems: string[] = [];
  if (!(seen.workersStarted > 0)) {
    problems.push(`no flight worker started: workersStarted was ${seen.workersStarted}`);
  }
  const samples = Math.min(seen.opacities.length, seen.frames.length);
  const badOpacity = seen.opacities.find((opacity) => opacity !== "1");
  const why: string[] = [];
  if (samples < MIN_SAMPLES) why.push(`only ${samples} of ${MIN_SAMPLES} samples`);
  if (badOpacity !== undefined) why.push(`opacity ${JSON.stringify(badOpacity)} is not "1"`);
  if (why.length > 0) problems.push(`the flight did not show: ${why.join("; ")}`);
  const first = seen.frames.slice(0, MIN_SAMPLES);
  let differing = 0;
  for (let i = 1; i < first.length; i++) {
    if (first[i] !== first[i - 1]) differing++;
  }
  if (differing < MIN_DIFFERING) {
    problems.push(
      `the flight stepped or froze: only ${differing} of ${Math.max(0, first.length - 1)} neighboring frame pairs changed among the first ${MIN_SAMPLES} samples`,
    );
  }
  if (seen.errors.length > 0) problems.push(`errors seen: ${seen.errors.join("; ")}`);
  if (seen.pageAfterPause === seen.pageBefore) {
    problems.push(
      `the picture jumped back to the start view: page canvas after pause is still ${JSON.stringify(seen.pageAfterPause)}`,
    );
  }
  if (seen.zoomAfterPause === seen.zoomBefore) {
    problems.push(
      `the flight moved nowhere: zoom after pause is still ${JSON.stringify(seen.zoomAfterPause)}`,
    );
  }
  return problems;
}
