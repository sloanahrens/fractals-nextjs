// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useManualCoordinates } from "../components/ui/useManualCoordinates";
import { boundsToView } from "../lib/mandelbrot";
import { MANUAL_NUMBER_MESSAGE } from "../lib/manualBounds";
import { formatCoordinate } from "../lib/zoomScale";
import type { FractalBounds } from "../types/fractal";

type Manual = ReturnType<typeof useManualCoordinates>;
type Field = Parameters<Manual["editManualCoordinate"]>[0];

// Both views are 4:3, so Apply takes a box as it stands and writes no note.
const VIEW: FractalBounds = { minReal: -2, maxReal: 2, minImaginary: -1.5, maxImaginary: 1.5 };
const OTHER: FractalBounds = { minReal: -1.25, maxReal: 0.75, minImaginary: -0.75, maxImaginary: 0.75 };
const BOX: Record<Field, string> = { minReal: "-1.25", maxReal: "0.75", minImaginary: "-0.75", maxImaginary: "0.75" };

function setup(bounds: FractalBounds = VIEW) {
  const onApply = vi.fn();
  const onEdit = vi.fn();
  const hook = renderHook((props: { bounds: FractalBounds }) => useManualCoordinates({ ...props, onApply, onEdit }), {
    initialProps: { bounds },
  });
  return { ...hook, onApply, onEdit };
}

// Types each box as its own edit, the way the panel does.
function typeBox(hook: { result: { current: Manual } }, values: Record<Field, string>): void {
  for (const [field, value] of Object.entries(values) as [Field, string][]) {
    act(() => hook.result.current.editManualCoordinate(field, value));
  }
}

describe("useManualCoordinates", () => {
  afterEach(cleanup);

  it("applies a good box by handing onApply the view it stands for, and calls onEdit for the typing", () => {
    const hook = setup();
    typeBox(hook, BOX);

    act(() => hook.result.current.applyManualCoordinates());

    expect(hook.onEdit).toHaveBeenCalled();
    expect(hook.onApply).toHaveBeenCalledWith(boundsToView(OTHER));
    expect(hook.result.current.manualMessage).toBeNull();
  });

  it("refuses an unreadable box with an error message and no onApply call", () => {
    const hook = setup();
    typeBox(hook, { ...BOX, minReal: "wide" });

    act(() => hook.result.current.applyManualCoordinates());

    expect(hook.result.current.manualMessage).toEqual({ kind: "error", text: MANUAL_NUMBER_MESSAGE });
    expect(hook.onApply).not.toHaveBeenCalled();
  });

  it("shows the new view in the boxes once bounds change after a box was typed in", () => {
    const hook = setup(VIEW);
    act(() => hook.result.current.editManualCoordinate("minReal", "-1"));

    hook.rerender({ bounds: OTHER });

    expect(hook.result.current.manualText("minReal", OTHER.minReal)).toBe(formatCoordinate(OTHER.minReal));
  });
});
