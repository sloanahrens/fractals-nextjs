// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useJuliaInputs } from "../components/ui/useJuliaInputs";
import { customConstantName } from "../lib/julia";

// Not a custom constant, so the boxes start empty and follow no name.
const NAMED = "classic";
const PAIR = customConstantName(0.5, -0.25);

type Julia = ReturnType<typeof useJuliaInputs>;

function setup(variant = NAMED) {
  const onConstant = vi.fn();
  const hook = renderHook((props: { variant: string }) => useJuliaInputs({ ...props, onConstant }), {
    initialProps: { variant },
  });
  return { ...hook, onConstant };
}

// Types one box as its own edit, the way the panel does.
function type(hook: { result: { current: Julia } }, field: "real" | "imaginary", text: string): void {
  act(() => hook.result.current.editJuliaInput(field, text));
}

describe("useJuliaInputs", () => {
  afterEach(cleanup);

  it("hands onConstant the custom name of a readable pair, once", () => {
    const hook = setup();
    type(hook, "real", "0.5");
    expect(hook.onConstant).not.toHaveBeenCalled();
    type(hook, "imaginary", "-0.25");
    expect(hook.onConstant).toHaveBeenCalledTimes(1);
    expect(hook.onConstant).toHaveBeenCalledWith(PAIR);
  });

  it("shows an unreadable value as an error and calls nothing", () => {
    const hook = setup();
    type(hook, "real", "abc");
    expect(hook.result.current.juliaRealText).toBe("abc");
    expect(hook.result.current.juliaInputError).not.toBeNull();
    expect(hook.onConstant).not.toHaveBeenCalled();
  });

  it("shows a custom constant set from outside in both boxes", () => {
    const hook = setup();
    hook.rerender({ variant: PAIR ?? "" });
    expect(hook.result.current.juliaRealText).toBe("0.5");
    expect(hook.result.current.juliaImaginaryText).toBe("-0.25");
    expect(hook.result.current.juliaInputError).toBeNull();
  });
});
