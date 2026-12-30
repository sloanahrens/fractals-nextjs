/**
 * A tour as a link: a short walk of several views, in order, in one fragment.
 *
 * Built out of the view codec (`viewLink.ts`): every stop is encoded by
 * `encodeView` and read back by `decodeView` under the codec's own keys, so a
 * stop is judged exactly as a single view is. The form is the view link's query
 * string with stops side by side: one column per field, each column the value
 * that field has in every stop, separated by `~`:
 *
 *   v=1&t.f=mandelbrot~julia&t.k=~Dendrite&t.x=-0.75~-0.5&t.y=0~0.25&t.z=1~400
 *
 * `v` is the codec's version; `t.f` is the fractal of stop 0, then stop 1. An
 * empty entry is a field that stop does not carry, read as the page's default
 * exactly as a missing key is. The `t.` prefix keeps the two readers apart.
 *
 * A stop carries what a view carries except the canvas size (the page's own)
 * and `i` when the zoom picks the count (writing `auto` is the default). Values
 * are percent-encoded with `encodeURIComponent` because the serializer would
 * escape the `~` that holds a column together; the codec's own writer escapes
 * `~` too, so a value it produced can never contain one. A full tour of long
 * stops (custom Julia constants, ten-digit negative centres, the deepest zoom,
 * the largest count) runs well past the 500 a single view is read up to, so a
 * tour owns a ceiling of its own.
 */

import { VIEW_LINK_VERSION, decodeView, encodeView } from "./viewLink";
import {
  DEFAULT_VIEW_LINK_UPDATES,
  viewLinkToUpdates,
  type ViewLinkUpdates,
} from "./viewLinkState";

/** The most stops a tour link carries. */
export const MAX_TOUR_STOPS = 8;

/** The fewest: a tour of one view is a view, and it has a link of its own. */
export const MIN_TOUR_STOPS = 2;

/**
 * The longest tour link worth reading, in characters. It owns its own limit so
 * the readers cannot be confused: a single view is read up to
 * `MAX_FRAGMENT_LENGTH` (500), a full tour of long stops a few hundred more.
 */
export const MAX_TOUR_LINK_LENGTH = 900;

/**
 * The fields a stop carries, in the codec's own order: the codec's keys less
 * `v` (the link's once) and less `w` and `h` (the page's canvas, not the
 * view's).
 */
const STOP_KEYS = [
  "f",
  "k",
  "x",
  "y",
  "z",
  "s",
  "r",
  "o",
  "m",
  "i",
] as const;

/** What makes a column a tour's own field rather than a view's. */
const COLUMN_PREFIX = "t.";

/** Between one stop's value and the next, inside a column. */
const STOP_SEPARATOR = "~";

/**
 * One stop as the codec's own fields, under the codec's own keys. Encoding goes
 * through `encodeView`, so a stop is written by exactly the rules a single view
 * is; what a stop does not carry is dropped afterwards.
 *
 * @param stop - The view this stop is
 * @returns Its fields by key, `""` for a field the codec did not write
 */
function stopFields(stop: ViewLinkUpdates): Map<string, string> {
  const text = encodeView({
    fractalType: stop.fractalType,
    variant: stop.variant,
    centerX: stop.centerX,
    centerY: stop.centerY,
    zoomLevel: stop.zoomLevel,
    colorScheme: stop.colorScheme,
    reverse: stop.reverse,
    shift: stop.shift,
    trap: stop.trap,
    autoIterationsOn: stop.autoIterationsOn,
    maxIterations: stop.maxIterations,
    // Any size the codec reads will do, since the columns are not written.
    canvasWidth: DEFAULT_VIEW_LINK_UPDATES.canvasWidth,
    canvasHeight: DEFAULT_VIEW_LINK_UPDATES.canvasHeight,
  });
  const fields = new URLSearchParams(text);
  const values = new Map<string, string>();

  for (const key of STOP_KEYS) values.set(key, fields.get(key) ?? "");

  // A stop without a count is drawn at the count its zoom asks for, so the
  // codec's `i=auto` is left out of the column.
  if (stop.autoIterationsOn) values.set("i", "");

  return values;
}

/**
 * The last {@link MAX_TOUR_STOPS} stops that are not the same view as one kept
 * later, in the order they were given. Only for a tour longer than a link can
 * hold: the earliest stops are dropped, and with them a stop repeating a later
 * one, so a link naming eight places is about eight places; "the same view"
 * means the same fields the codec wrote.
 *
 * @param rows - Every stop's fields, in order
 * @returns The last distinct eight, in order; fewer when fewer are distinct
 */
function lastDistinctStops(rows: Map<string, string>[]): Map<string, string>[] {
  const kept: Map<string, string>[] = [];
  const seen = new Set<string>();

  for (let i = rows.length - 1; i >= 0 && kept.length < MAX_TOUR_STOPS; i--) {
    const key = STOP_KEYS.map((field) => rows[i].get(field) ?? "").join(
      "\u0000",
    );
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(rows[i]);
  }

  return kept.reverse();
}

/**
 * The link for a tour. Fewer than {@link MIN_TOUR_STOPS} stops has no link; a
 * longer tour is cut to its last {@link MAX_TOUR_STOPS} distinct stops. Columns
 * are written in the codec's key order, so one tour is one string.
 *
 * @param stops - The views to walk, in order
 * @returns The fragment's text, beginning `v=1&` and with no leading `#`; null
 *   when there are too few stops to be a tour, or when the link those stops
 *   make is longer than {@link MAX_TOUR_LINK_LENGTH} can be read back at
 */
export function encodeTourLink(stops: ViewLinkUpdates[]): string | null {
  if (!Array.isArray(stops) || stops.length < MIN_TOUR_STOPS) return null;

  const rows =
    stops.length > MAX_TOUR_STOPS
      ? lastDistinctStops(stops.map(stopFields))
      : stops.map(stopFields);
  if (rows.length < MIN_TOUR_STOPS) return null;

  const parts = [`v=${VIEW_LINK_VERSION}`];

  for (const key of STOP_KEYS) {
    const column = rows.map((row) => row.get(key) ?? "");
    if (column.every((value) => value === "")) continue;

    parts.push(
      `${COLUMN_PREFIX}${key}=${column.map(encodeURIComponent).join(STOP_SEPARATOR)}`,
    );
  }

  const text = parts.join("&");

  return text.length > MAX_TOUR_LINK_LENGTH ? null : text;
}

/**
 * The stop at one place in the columns, or null when it carries nothing this
 * build can read. Column values go back under their own keys to `decodeView`,
 * with this link's version as `v`, so what makes a stop readable is exactly
 * what makes a view readable.
 *
 * @param columns - The values of each field, one per stop
 * @param index - Which stop to read
 * @returns The stop, filled in with the page's defaults for what it does not
 *   carry; null when no field of it was readable
 */
function stopAt(
  columns: Map<string, string[]>,
  index: number,
): ViewLinkUpdates | null {
  const pairs: [string, string][] = [["v", String(VIEW_LINK_VERSION)]];

  for (const key of STOP_KEYS) {
    const value = columns.get(key)?.[index];
    if (value) pairs.push([key, value]);
  }
  if (pairs.length === 1) return null;

  const decoded = decodeView(new URLSearchParams(pairs).toString());

  return Object.keys(decoded).length === 0 ? null : viewLinkToUpdates(decoded);
}

/**
 * The tour a link describes.
 *
 * Reading trusts nothing: the version must be this build's, the length within
 * {@link MAX_TOUR_LINK_LENGTH}, and every field is judged by the codec. Nothing
 * here throws, even for a truncated paste or a percent sign at the end. A stop
 * with no readable field is dropped and the rest of the walk kept, because one
 * bad name in a list of views is not the end of the list.
 *
 * @param text - The link, with or without its leading `#`
 * @returns The stops, each filled in with the page's defaults, up to
 *   {@link MAX_TOUR_STOPS} of them; null for a link of another version, for one
 *   past {@link MAX_TOUR_LINK_LENGTH}, and for fewer than
 *   {@link MIN_TOUR_STOPS} readable stops
 */
export function decodeTourLink(text: string): ViewLinkUpdates[] | null {
  if (typeof text !== "string") return null;
  if (text.length > MAX_TOUR_LINK_LENGTH) return null;

  const body = text.startsWith("#") ? text.slice(1) : text;
  const fields = new URLSearchParams(body);

  if (fields.get("v") !== String(VIEW_LINK_VERSION)) return null;

  const columns = new Map<string, string[]>();
  let longest = 0;

  for (const key of STOP_KEYS) {
    const column = fields.get(`${COLUMN_PREFIX}${key}`);
    if (column === null) continue;

    const values = column.split(STOP_SEPARATOR);
    columns.set(key, values);
    longest = Math.max(longest, values.length);
  }

  const count = Math.min(longest, MAX_TOUR_STOPS);
  if (count < MIN_TOUR_STOPS) return null;

  const stops: ViewLinkUpdates[] = [];
  for (let index = 0; index < count; index++) {
    const stop = stopAt(columns, index);
    if (stop !== null) stops.push(stop);
  }

  return stops.length >= MIN_TOUR_STOPS ? stops : null;
}
