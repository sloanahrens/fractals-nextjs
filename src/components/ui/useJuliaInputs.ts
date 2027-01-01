"use client";

import { useState } from "react";

import {
  isCustomJuliaConstant,
  parseCustomConstantInput,
} from "../../lib/customConstantInput";
import { parseJuliaConstant } from "../../lib/julia";

export interface UseJuliaInputsOptions {
  /** The constant the picture is drawn with; the boxes follow it when it moves another way. */
  variant: string;
  /** Sets the constant for a readable pair typed into the boxes; the page says what that does to the view. */
  onConstant: (name: string) => void;
}

/** The Real and Imaginary boxes of a custom Julia constant, with their error and typing. */
export function useJuliaInputs({ variant, onConstant }: UseJuliaInputsOptions) {
  // The boxes of a custom constant hold what the user typed, so a half-typed
  // "0." is not rewritten under their fingers. They follow the constant when it
  // moves for any other reason — a link, a saved view, the select — by adjusting
  // during the render that sees a new name, the way the coordinate boxes follow
  // the bounds. A name the boxes themselves produced is recorded as synced where
  // it is set, which is what keeps them from being rewritten to its canonical
  // spelling.
  const [juliaRealText, setJuliaRealText] = useState("");
  const [juliaImaginaryText, setJuliaImaginaryText] = useState("");
  const [juliaInputError, setJuliaInputError] = useState<string | null>(null);
  const [syncedVariant, setSyncedVariant] = useState(variant);
  if (syncedVariant !== variant) {
    setSyncedVariant(variant);
    const point = isCustomJuliaConstant(variant)
      ? parseJuliaConstant(variant)
      : null;
    if (point !== null) {
      setJuliaRealText(String(point.real));
      setJuliaImaginaryText(String(point.imaginary));
    }
    setJuliaInputError(null);
  }

  // Typing in either box. A readable pair goes to `onConstant`; anything else
  // says why and leaves the constant, and so the picture, as it was.
  const editJuliaInput = (field: "real" | "imaginary", text: string) => {
    const realText = field === "real" ? text : juliaRealText;
    const imaginaryText = field === "imaginary" ? text : juliaImaginaryText;

    if (field === "real") setJuliaRealText(text);
    else setJuliaImaginaryText(text);

    const result = parseCustomConstantInput(realText, imaginaryText);
    if ("error" in result) {
      setJuliaInputError(result.error);
      return;
    }

    setJuliaInputError(null);
    // The same point written another way ("0.50" for "0.5") is not a new
    // constant, and a new constant would reframe the view.
    if (result.constant === variant) return;
    setSyncedVariant(result.constant);
    onConstant(result.constant);
  };

  return { juliaRealText, juliaImaginaryText, juliaInputError, editJuliaInput };
}
