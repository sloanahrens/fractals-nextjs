"use client";

import { useState } from "react";

import { boundsToView } from "../../lib/mandelbrot";
import {
  MANUAL_FITTED_MESSAGE,
  checkManualBounds,
  hasBaseAspect,
  readManualCoordinate,
} from "../../lib/manualBounds";
import { formatCoordinate } from "../../lib/zoomScale";
import type { FractalBounds, ZoomState } from "../../types/fractal";

// The four manual coordinate boxes. A field is present only once the user has
// typed in it; while it is absent the box shows the current view.
type ManualField = "minReal" | "maxReal" | "minImaginary" | "maxImaginary";

// What the coordinate panel has to say after an Apply: why it could not run, or
// what it did with a box of another shape than the view.
type ManualMessage = { kind: "error" | "note"; text: string };

export interface UseManualCoordinatesOptions {
  /** The view the page is on; the boxes mirror it until they are typed in. */
  bounds: FractalBounds;
  /** Puts a checked box on screen, as the page's view of it. */
  onApply: (view: ZoomState) => void;
  /** A box was typed in, so the view is no longer the preset's. */
  onEdit: () => void;
}

/** The Manual Coordinates panel's boxes and Apply; the page supplies what a view change does. */
export function useManualCoordinates({ bounds, onApply, onEdit }: UseManualCoordinatesOptions) {
  // Manual coordinate inputs. Only text the user typed is held here, so a box
  // that has not been touched reads straight off the view and Apply reuses the
  // view's own float64 rather than the rounded text on screen.
  const [manualDraft, setManualDraft] = useState<
    Partial<Record<ManualField, string>>
  >({});
  // The message belongs to a draft: typing in a box replaces what the last
  // Apply said, and Apply itself always says something, so there is no third
  // event to clear it on. A view that moves underneath an untouched panel
  // leaves the text alone until the next Apply, which is the earliest moment
  // the message can describe the boxes again.
  const [manualMessage, setManualMessage] = useState<ManualMessage | null>(
    null,
  );

  // The boxes mirror the current view until the user edits them, so they
  // resync whenever the view moves (zoom/pan, preset, reset). Adjusting the
  // state during the render that sees the new bounds is the documented
  // alternative to a sync effect:
  // https://react.dev/reference/react/useState#storing-information-from-previous-renders
  const [syncedBounds, setSyncedBounds] = useState(bounds);
  if (syncedBounds !== bounds) {
    setSyncedBounds(bounds);
    setManualDraft({});
  }

  const manualText = (field: ManualField, value: number): string =>
    manualDraft[field] ?? formatCoordinate(value);

  // What Apply should use for a box: exactly what was typed, or the view's own
  // value when the box still shows the view.
  const manualValue = (field: ManualField, fallback: number): number => {
    const typed = manualDraft[field];
    return typed === undefined ? fallback : readManualCoordinate(typed);
  };

  const editManualCoordinate = (field: ManualField, value: string) => {
    setManualDraft((draft) => ({ ...draft, [field]: value }));
    setManualMessage(null);
    onEdit();
  };

  const applyManualCoordinates = () => {
    const checked = checkManualBounds({
      minReal: manualValue("minReal", bounds.minReal),
      maxReal: manualValue("maxReal", bounds.maxReal),
      minImaginary: manualValue("minImaginary", bounds.minImaginary),
      maxImaginary: manualValue("maxImaginary", bounds.maxImaginary),
    });

    if (!checked.ok) {
      setManualMessage({ kind: "error", text: checked.messages.join(" ") });
      return;
    }

    // Calculate center and zoom from manual bounds
    onApply(boundsToView(checked.bounds));

    // A box of another shape is fitted to the view rather than refused — the
    // width is what survives, around the box's own centre — and the panel says
    // so, because nothing on screen would show what happened to the rest.
    setManualMessage(
      hasBaseAspect(checked.bounds)
        ? null
        : { kind: "note", text: MANUAL_FITTED_MESSAGE },
    );
  };

  return { manualText, editManualCoordinate, applyManualCoordinates, manualMessage };
}
