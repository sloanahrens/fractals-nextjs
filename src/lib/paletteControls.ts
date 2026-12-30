/**
 * The Settings drawer's colour controls: the arithmetic between
 * `colorMapping.ts`'s palette settings and the controls. The Shift slider
 * runs 0 to 100 whole percent while the view holds a fraction of a turn, and
 * Reverse and Reset colours need one answer to whether the palette is the
 * scheme's own. Kept out of the page so a Node suite can drive it.
 *
 * A shift is a distance round a loop, read modulo a whole turn as the mapping
 * and link codec (`viewLink.ts`) do; {@link normalizeShift} is that one
 * reading. The Look control's trap choices live here too: Reset colours turns
 * a trap off with the other two settings.
 */

import type { TrapShape } from "../types/fractal";
import { TRAP_SHAPES } from "./orbitTrap";

/** Whether the palette starts walked backwards: it does not. */
export const DEFAULT_REVERSE = false;

/** How far round the palette the walk starts: not at all. */
export const DEFAULT_SHIFT = 0;

/** Whether an orbit trap colours the picture: none does. */
export const DEFAULT_TRAP: TrapShape | null = null;

/** The Trap select's value for no trap. */
export const TRAP_OFF_VALUE = "off";

/** The Shift slider's left end, as the percent the control shows. */
export const SHIFT_PERCENT_MIN = 0;

/** The Shift slider's right end: a whole turn, the same as none. */
export const SHIFT_PERCENT_MAX = 100;

/**
 * A shift as the mapping reads it: a fraction of a turn in [0, 1). Any finite
 * number is a shift and only where it lands matters; a non-number is no shift
 * (a `NaN` would paint a picture of no colours).
 */
export function normalizeShift(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    return DEFAULT_SHIFT;

  return value - Math.floor(value);
}

/**
 * A shift as the slider shows it: whole percent, 0 to 100. The step is 1, so
 * a two-decimal shift from a link lands on the nearest step. Held to the
 * travel, not read modulo a turn: the far end is a whole turn and must stay
 * there, or a drag to the right would snap the thumb back to nought.
 */
export function shiftToPercent(shift: number): number {
  if (!Number.isFinite(shift)) return SHIFT_PERCENT_MIN;

  const held = Math.min(1, Math.max(0, shift));

  return Math.round(held * SHIFT_PERCENT_MAX);
}

/**
 * A slider position as a fraction of a turn. Out-of-travel percent is held to
 * the nearer end, and a non-finite one is the default.
 */
export function percentToShift(percent: number): number {
  if (!Number.isFinite(percent)) return DEFAULT_SHIFT;

  const whole = Math.min(
    SHIFT_PERCENT_MAX,
    Math.max(SHIFT_PERCENT_MIN, Math.round(percent)),
  );

  return whole / SHIFT_PERCENT_MAX;
}

/** The Shift slider's readout: the percent with a percent sign, "35%". */
export function formatShiftPercent(percent: number): string {
  return `${percent}%`;
}

/**
 * Whether the palette is as the scheme has it, so Reset colours has nothing
 * to put back. Judged exactly, not modulo a turn: a slider at its far end
 * draws the same colours as at nought but is a setting the visitor made, and
 * a non-number shift is never the default. A trap on is also something to put
 * back.
 */
export function isDefaultColorOptions(
  reverse: boolean,
  shift: number,
  trap: TrapShape | null = DEFAULT_TRAP,
): boolean {
  return (
    reverse === DEFAULT_REVERSE &&
    shift === DEFAULT_SHIFT &&
    trap === DEFAULT_TRAP
  );
}

/**
 * The Look control's choices, in menu order: Normal (trap off) first, so the
 * resting state reads as a choice. Each trap label names the shape (the
 * owner's spelling, "Orbit Trap", capital T); the values are the link key's
 * spellings (`m=point|line|circle`) and `off`, so every build reads a link the
 * same picture. The Look button shows the label alone, its name in an
 * `sr-only` prefix.
 */
export const TRAP_CONTROL_OPTIONS: readonly { value: string; label: string }[] =
  [
    { value: TRAP_OFF_VALUE, label: "Normal" },
    ...TRAP_SHAPES.map((shape) => ({
      value: shape,
      label: `Orbit Trap: ${shape.charAt(0).toUpperCase()}${shape.slice(1)}`,
    })),
  ];

/** The select's value for a trap: the shape's name, or the off choice. */
export function trapToControl(trap: TrapShape | null): string {
  return trap ?? TRAP_OFF_VALUE;
}

/**
 * The trap a select value names, or null for off. Any other value is off, so
 * an unknown value never reaches the renderer.
 */
export function controlToTrap(value: string): TrapShape | null {
  return TRAP_SHAPES.find((shape) => shape === value) ?? null;
}

/**
 * The keys a range input moves its own value with, kept here because it is a
 * fact about the control: a changing key press is a view change, Tab is not.
 */
const SHIFT_SLIDER_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

/** Whether a key press (`KeyboardEvent.key`) moves the Shift slider. */
export function shiftSliderKeyChangesValue(key: string): boolean {
  return SHIFT_SLIDER_KEYS.has(key);
}
