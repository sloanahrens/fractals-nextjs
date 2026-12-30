/**
 * A walk somebody shared: the stops a tour link names, in order, and how far
 * the walk has got. `tourLink.ts` defines a walk (up to eight views in one
 * fragment) and `tour.ts` is where the unattended tour goes next; this plays
 * one: the first stop is the view the page opens on, the rest show in order,
 * one per dwell, fading as the Tour's hops do, then the ordinary tour carries
 * on from the last stop, so a shared walk is a way in rather than a second
 * kind of tour. Pure, with no clock of its own: `nextPlaylistStop` returns the
 * stop and the walk after it; state is never changed, so a walk can be
 * replayed.
 */

import { MAX_TOUR_STOPS, MIN_TOUR_STOPS } from "./tourLink";
import { viewLinkUpdatesFrom, type ViewLinkUpdates } from "./viewLinkState";

/**
 * The fields that say which picture a view is: all a link carries but canvas
 * size, which is the page's business, not the view's (`tourLink.ts` drops it
 * from a stop for the same reason).
 */
const VIEW_FIELDS = [
  "fractalType",
  "variant",
  "centerX",
  "centerY",
  "zoomLevel",
  "colorScheme",
  "reverse",
  "shift",
  "trap",
  "autoIterationsOn",
  "maxIterations",
] as const;

/**
 * A walk of several views and how far through it the page is. The current stop
 * is not held: it is the `view` the next stop is judged against, and `stops`
 * is what is left. A given-up walk has no stops left, making stopping final
 * rather than a pause.
 */
export interface PlaylistState {
  /** The stops still to visit, in the order the link names them. */
  readonly stops: readonly ViewLinkUpdates[];
  /** The view on screen: what a stop is compared with to see it is the one up. */
  readonly view: ViewLinkUpdates;
}

/** A stop to show, and the walk after showing it. */
export interface PlaylistStep {
  /** The view to go to. */
  readonly stop: ViewLinkUpdates;
  /** What is left of the walk once it is on screen. */
  readonly state: PlaylistState;
}

/**
 * Whether two views are the same picture. Canvas size is not part of it: a
 * stop carries none (`tourLink.ts`), and a view on a 400 px canvas is the view
 * on an 800 px one.
 */
export function sameView(a: ViewLinkUpdates, b: ViewLinkUpdates): boolean {
  return VIEW_FIELDS.every((field) => a[field] === b[field]);
}

/**
 * The walk a tour link asks for, or null for fewer than
 * {@link MIN_TOUR_STOPS} stops (one view is a view, with a link of its own).
 * A longer list is taken as it is — a link never carries more than
 * {@link MAX_TOUR_STOPS} — with `view` compared against the first stop so the
 * stop the link already put up is not shown twice.
 */
export function createPlaylist(
  stops: readonly ViewLinkUpdates[],
  view: ViewLinkUpdates,
): PlaylistState | null {
  if (stops.length < MIN_TOUR_STOPS) return null;

  return { stops, view };
}

/**
 * The next stop of the walk, or null when none is left. A stop that is the
 * view on screen is skipped, not stopped at: showing it would draw the picture
 * already up. That covers the link's first stop, already up, and any place
 * named twice in a row. Null also answers a walk given up ({@link stopPlaylist})
 * or run out; to the caller both mean the tour carries on wandering.
 */
export function nextPlaylistStop(state: PlaylistState): PlaylistStep | null {
  for (let index = 0; index < state.stops.length; index++) {
    const stop = state.stops[index];
    if (sameView(stop, state.view)) continue;

    return {
      stop,
      state: { stops: state.stops.slice(index + 1), view: stop },
    };
  }

  return null;
}

/**
 * Give the walk up: a taken-back tour — a key, touch, click or navigation —
 * does not resume, so what is left is thrown away and
 * {@link nextPlaylistStop} always returns null. The next tour is the ordinary
 * one.
 */
export function stopPlaylist(state: PlaylistState): PlaylistState {
  return { ...state, stops: [] };
}

/**
 * The stops a tour link would name for a journey: places visited in order, the
 * view on screen last (it may not yet be in the journey's record, and a walk
 * ends where the visitor is). A view visited twice is one stop at the later
 * visit, since two entries of one picture are one place to be shown; more than
 * {@link MAX_TOUR_STOPS} keeps the last, preserving the recent half and the
 * current view.
 *
 * @param fragments - Journey entries as the address bar holds them: view links,
 *   `""` for the opening entry with none, or whatever was pasted
 * @param current - The view on screen
 */
export function playlistStops(
  fragments: readonly string[],
  current: ViewLinkUpdates,
): ViewLinkUpdates[] {
  const kept: ViewLinkUpdates[] = [];

  for (const view of [
    ...fragments.map((text) => viewLinkUpdatesFrom(text)),
    current,
  ]) {
    const seen = kept.findIndex((other) => sameView(other, view));
    if (seen !== -1) kept.splice(seen, 1);
    kept.push(view);
  }

  return kept.slice(-MAX_TOUR_STOPS);
}
