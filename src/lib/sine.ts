import type { ComplexNumber, FractalKind, TrapShape } from "../types/fractal";
import { TRAP_CYCLE_TOLERANCE, trapKey, trapKeyToDistance } from "./orbitTrap";

/**
 * How far off the real axis an orbit must get to count as run away: |Im z|
 * above this ends the orbit. There is no theorem radius as for squaring, but
 * sin of a large imaginary part is about e^|Im z| / 2, so a step from this
 * height is roughly e^20 / 2 = 2.4e8 times c away and the orbit is gone in
 * practice. Fractint's "sine" uses 64; 20 keeps `Math.exp` finite, since the
 * test is read after every step, so no orbit hands `exp` more than 20 plus the
 * one step that left.
 */
export const SINE_ESCAPE_HEIGHT = 20;

/**
 * Where every orbit starts: pi / 2, the critical point of c sin(z) (where the
 * derivative c cos(z) is zero). sin(pi / 2) = 1, so the first step lands on c
 * and the picture is the c whose critical orbit does not run away, as for z^2 + c.
 */
export const SINE_START = Math.PI / 2;

/**
 * The radius inside which a c never leaves, known in closed form: |sin z| <=
 * sinh |z|, so a step from modulus <= |c| lands at <= |c| sinh |c|, which is
 * <= |c| when sinh |c| <= 1, i.e. |c| <= asinh(1) = 0.8813... The first step
 * lands on c, so every point stays in the disc of radius |c|, under the limit;
 * 0 attracts since its multiplier is c, and the central disc runs on to |c| = 1.
 * Like Mandelbrot's cardioid it answers the count at once, leaving the orbit
 * and trap loops to walk.
 */
export const SINE_INTERIOR_RADIUS = Math.asinh(1);

const SINE_INTERIOR_RADIUS_SQUARED =
  SINE_INTERIOR_RADIUS * SINE_INTERIOR_RADIUS;

/**
 * How near a point must come to one saved a few steps back for the walk to try
 * a cycle proof (see {@link cycleIsTrapped}); the saving doubles its reach
 * each time, as in `sineTrap`, offering points 1, 2, 4, ... steps old. This
 * only decides whether the proof is attempted -- the distance cannot change a
 * count -- so it trades time: loose spends attempts on returns that prove
 * nothing, tight never spends them. A millionth is a three-thousandth of a
 * pixel at the opening view.
 */
const SINE_RETURN_TOLERANCE = 1e-6;

/**
 * The longest span, in steps, a certified cycle may close over: the proof
 * re-walks the span, so a whole-cap span would cost more than it saves.
 */
const SINE_CYCLE_MAX_STEPS = 32;

/**
 * How many times one walk may try the proof: a near-return that proves
 * nothing costs the span's steps and leaves the walk running, so three
 * attempts bound that cost; later returns are left to the plain walk.
 */
const SINE_CYCLE_ATTEMPTS = 3;

/**
 * The balls around 0 that hold an orbit for good, paired with the largest |c|
 * squared each covers; the first pair the point's |c| fits is used. If an
 * orbit reaches modulus <= R, every later point has modulus <= |c| sinh R, so
 * with |c| sinh R <= R the whole orbit stays in the ball of radius R (height
 * <= R < 1, far below the escape height) and the point is in the set. That is
 * the asinh(1) argument applied once the orbit has come in, carrying it past
 * |c| = asinh(1) up to |c| = 1. Each radius is the bound R / sinh R rounded
 * down: 0.5 -> 0.95, 0.25 -> 0.989, 0.1 -> 0.998, 0.05 -> 0.9995, 0.01 ->
 * 0.99998; a wider ball catches the orbit sooner, so widest comes first. No
 * row for |c| < asinh(1), whose points the disc answers first.
 * `sine.test.ts` holds every row to |c| sinh R <= R.
 */
export const SINE_TRAP_RADII: readonly (readonly [number, number])[] = [
  [0.9025, 0.25],
  [0.978121, 0.0625],
  [0.996004, 0.01],
  [0.99900025, 0.0025],
  [0.99996, 0.0001],
];

/**
 * The squared radius of the ball that holds this c's orbit once it arrives, or
 * 0 when no ball does (|c| at least 1, where 0 is no longer attracting).
 * @param cSquared - |c| squared
 * @returns The ball's squared radius, or 0 for none
 */
function trapRadiusSquared(cSquared: number): number {
  for (const [cMaxSquared, radiusSquared] of SINE_TRAP_RADII) {
    if (cSquared <= cMaxSquared) return radiusSquared;
  }

  return 0;
}

/** cosh of the escape height: the most |sin z| can be across when |Im z| is at the height. */
const COSH_ESCAPE_HEIGHT = Math.cosh(SINE_ESCAPE_HEIGHT);

/**
 * The fractional part of the count for an orbit that has just left. The usual
 * n + 1 - log2(log2 |z|) is for a step that squares; here |Im z| goes through
 * an exponential. An orbit whose last point sat at |Im z| <= H lands at most
 * |c| cosh(H) up (|Im (c sin z)| <= |c| |sin z| <= |c| cosh(Im z)) and, having
 * left, at least H, so ln(Y / H) / ln(|c| cosh(H) / H) runs 0 to 1 across the
 * band and counts agree across every band's edge instead of stepping.
 * @param iterations - The steps the orbit survived, the whole count
 * @param height - |Im z| after the step that left, which is above SINE_ESCAPE_HEIGHT
 * @param cMagnitude - |c|
 * @returns The smooth count, between iterations and iterations + 1
 */
function smoothCount(
  iterations: number,
  height: number,
  cMagnitude: number,
): number {
  const range = Math.log(
    (cMagnitude * COSH_ESCAPE_HEIGHT) / SINE_ESCAPE_HEIGHT,
  );
  if (!(range > 0)) return iterations + 1;

  const fraction = Math.log(height / SINE_ESCAPE_HEIGHT) / range;

  return iterations + 1 - Math.min(1, Math.max(0, fraction));
}

/**
 * Prove a walk can never leave from a return it just made: the walk went
 * `steps` steps from `from` to `now` (within the return tolerance, checked by
 * the caller). Let g = f^steps, f(z) = c sin z. g sends B(from, r) into a ball
 * of radius q about `now`, where q grows per step as q_{j+1} <= |c| (|cos z_j|
 * + q_j cosh(|Im z_j| + q_j)) q_j (since |f'| = |c cos z| and |sin| <= cosh |Im z|).
 * If q + |now - from| <= r, g maps B(from, r) into itself, so an orbit in it
 * once is in it forever: no contraction is needed. r is the least with
 * r >= q(r) + |now - from|, found from twice the gap upward; q grows with r,
 * so the walk may fail to settle and then this answers no. The balls must also
 * stay under `SINE_ESCAPE_HEIGHT`, and the proof re-walks the very steps taken,
 * with the same arithmetic as the walk.
 * @param cReal - Real part of c
 * @param cImaginary - Imaginary part of c
 * @param cMagnitude - |c|
 * @param from - The point the walk returned to, a whole `steps` steps back
 * @param now - Where the walk is, within the return tolerance of `from`
 * @param steps - How many steps separate the two, at most SINE_CYCLE_MAX_STEPS
 * @returns True only when the ball is proved to be held, so the count is the cap
 */
export function cycleIsTrapped(
  cReal: number,
  cImaginary: number,
  cMagnitude: number,
  fromReal: number,
  fromImaginary: number,
  nowReal: number,
  nowImaginary: number,
  steps: number,
): boolean {
  const gap = Math.hypot(nowReal - fromReal, nowImaginary - fromImaginary);

  for (let attempt = 0, radius = 2 * gap; attempt < 2; attempt++) {
    // Carry a ball of this radius along the very steps that were taken, the
    // centre following the orbit and the radius growing by the bound above.
    let image = radius;
    let real = fromReal;
    let imaginary = fromImaginary;
    let tallest = Math.abs(imaginary) + radius;

    for (let step = 0; step < steps; step++) {
      const up = Math.exp(imaginary);
      const down = 1 / up;
      const cosh = (up + down) / 2;
      const sinh = (up - down) / 2;
      const cosine = Math.hypot(Math.cos(real) * cosh, Math.sin(real) * sinh);
      const growth =
        cMagnitude * (cosine + image * Math.cosh(Math.abs(imaginary) + image));
      image *= growth;
      if (!(image < 2)) return false;

      const sineReal = (Math.sin(real) * (up + down)) / 2;
      const sineImaginary = (Math.cos(real) * (up - down)) / 2;
      real = cReal * sineReal - cImaginary * sineImaginary;
      imaginary = cReal * sineImaginary + cImaginary * sineReal;

      const height = Math.abs(imaginary) + image;
      if (height > tallest) tallest = height;
    }

    if (image + gap <= radius) return tallest < SINE_ESCAPE_HEIGHT;

    const least = (image + gap) / (1 - image / radius);
    if (!(least > 0) || least > 2) return false;
    radius = least;
  }

  return false;
}

/**
 * Walk one sine orbit from z = pi / 2 and count the steps it survives. The
 * step is z -> c sin(z) with sin(x + iy) = sin x cosh y + i cos x sinh y, so
 * (cx s - cy t) + i (cx t + cy s); cosh and sinh share one e^y, so a step costs
 * one `exp`, one `sin` and one `cos`. The orbit ends the step it lands above
 * {@link SINE_ESCAPE_HEIGHT}, counted by steps completed as Mandelbrot's loop
 * does; a point that never does returns the cap.
 *
 * Two proofs end a walk at the cap's count early: the orbit has come into a
 * ball around 0 that holds it (see {@link SINE_TRAP_RADII}), or it returns to
 * its own neighbourhood and is held there (see {@link cycleIsTrapped}). Each is
 * a bound on where the orbit can go, never a reading of where it has been; they
 * matter because in-set pixels outside the asinh(1) disc run four fifths of
 * the loop's steps at the opening view.
 *
 * The set is the same under c -> -c and conjugation of c, so the picture is
 * symmetric about both axes. Sin is odd, so the orbit of -c has the
 * even-numbered points of c's orbit and the negatives of the odd-numbered
 * ones; the heights match, so both leave on the same step. Conjugating c
 * conjugates every point, since the start is real.
 * @param c - Point in the complex plane to test
 * @param maxIterations - Maximum number of iterations to perform
 * @param smooth - Whether to return the fractional (smooth) count
 * @returns Number of iterations before the point escapes (or maxIterations if it doesn't escape)
 */
function sineIterations(
  c: ComplexNumber,
  maxIterations: number,
  smooth: boolean,
): number {
  const cReal = c.real;
  const cImaginary = c.imaginary;
  const cSquared = cReal * cReal + cImaginary * cImaginary;

  // The disc of radius asinh(1) is in the set by a two-line argument, and most
  // of the cost of a view framed on the set is its in-set pixels running the cap.
  if (cSquared < SINE_INTERIOR_RADIUS_SQUARED) {
    return maxIterations;
  }

  // Beyond the disc most of the in-set pixels still come in to 0, and once one
  // is in this ball it can never leave: a shortcut for them, a plain walk for
  // the rest (see SINE_TRAP_RADII). Zero when |c| is at least 1.
  const trapSquared = trapRadiusSquared(cSquared);

  let real = SINE_START;
  let imaginary = 0;

  // Brent's saving, as in sineTrap: keep a point saved 1, 2, 4, ... steps
  // back, so a point that comes back within the return tolerance of it can
  // have the cycle proof tried on it. The saving and the tolerance decide only
  // when the proof is attempted; the proof alone decides whether the walk ends.
  let savedReal = SINE_START;
  let savedImaginary = 0;
  let savedStep = -1;
  let sinceSave = 0;
  let saveEvery = 1;
  let attempts = 0;

  for (let iterations = 0; iterations < maxIterations; iterations++) {
    const up = Math.exp(imaginary);
    const down = 1 / up;
    const sineReal = (Math.sin(real) * (up + down)) / 2;
    const sineImaginary = (Math.cos(real) * (up - down)) / 2;
    real = cReal * sineReal - cImaginary * sineImaginary;
    imaginary = cReal * sineImaginary + cImaginary * sineReal;

    const height = Math.abs(imaginary);
    if (height > SINE_ESCAPE_HEIGHT) {
      if (!smooth) {
        return iterations;
      }

      return smoothCount(iterations, height, Math.hypot(cReal, cImaginary));
    }

    // The escape test comes first, so a point that has just left is counted as
    // gone before any proof can call the orbit held.
    if (trapSquared > 0 && real * real + imaginary * imaginary <= trapSquared) {
      return maxIterations;
    }

    if (
      attempts < SINE_CYCLE_ATTEMPTS &&
      Math.abs(real - savedReal) < SINE_RETURN_TOLERANCE &&
      Math.abs(imaginary - savedImaginary) < SINE_RETURN_TOLERANCE
    ) {
      attempts++;
      const steps = iterations - savedStep;

      if (
        steps > 0 &&
        steps <= SINE_CYCLE_MAX_STEPS &&
        cycleIsTrapped(
          cReal,
          cImaginary,
          Math.hypot(cReal, cImaginary),
          savedReal,
          savedImaginary,
          real,
          imaginary,
          steps,
        )
      ) {
        return maxIterations;
      }
    }

    if (++sinceSave === saveEvery) {
      savedReal = real;
      savedImaginary = imaginary;
      savedStep = iterations;
      saveEvery *= 2;
      sinceSave = 0;
    }
  }

  return maxIterations;
}

/**
 * The closest a sine orbit from z = pi / 2 comes to a trap shape: the count's
 * own loop with a running minimum, allocating nothing. It counts landed points
 * (not the start), including the leaving one, and stops on escape, the cap, or
 * a closed cycle (Brent's check; see `escapeTimeTrap` in mandelbrot.ts). The
 * kind's `orbit` walk is the oracle (`trapDistance.test.ts`).
 * @param c - Point in the complex plane to test
 * @param maxIterations - Most steps to walk
 * @param shape - Which trap the distance is to
 * @returns The least distance reached, or Infinity when no step was measured
 */
function sineTrap(
  c: ComplexNumber,
  maxIterations: number,
  shape: TrapShape,
): number {
  let real = SINE_START;
  let imaginary = 0;
  let savedReal = SINE_START;
  let savedImaginary = 0;
  let sinceSave = 0;
  let saveEvery = 1;
  let least = Infinity;

  for (let steps = 0; steps < maxIterations; steps++) {
    const up = Math.exp(imaginary);
    const down = 1 / up;
    const sineReal = (Math.sin(real) * (up + down)) / 2;
    const sineImaginary = (Math.cos(real) * (up - down)) / 2;
    real = c.real * sineReal - c.imaginary * sineImaginary;
    imaginary = c.real * sineImaginary + c.imaginary * sineReal;

    const key = trapKey(shape, real, imaginary);
    if (key < least) least = key;

    if (Math.abs(imaginary) > SINE_ESCAPE_HEIGHT) break;

    if (
      Math.abs(real - savedReal) < TRAP_CYCLE_TOLERANCE &&
      Math.abs(imaginary - savedImaginary) < TRAP_CYCLE_TOLERANCE
    ) {
      break;
    }
    if (++sinceSave === saveEvery) {
      savedReal = real;
      savedImaginary = imaginary;
      saveEvery *= 2;
      sinceSave = 0;
    }
  }

  return trapKeyToDistance(shape, least);
}

/**
 * The sine set as a {@link FractalKind}: the point handed over is the constant
 * c in z -> c sin(z), and every orbit starts from the critical point pi / 2.
 * Like the Tricorn it is a single picture, so its id is all the picker carries.
 */
export const sineKind: FractalKind = {
  id: "sine",
  iterations(point, maxIterations, smooth) {
    return sineIterations(point, maxIterations, smooth);
  },
  escapeInfo(point, maxIterations) {
    const steps = sineIterations(point, maxIterations, false);

    return { steps, escaped: steps < maxIterations };
  },
  trapDistance(point, maxIterations, trap) {
    return sineTrap(point, maxIterations, trap);
  },
  orbit(point, maxSteps) {
    // The count's own loop with the points kept, so the path the plot draws is
    // the path the colour was read from.
    const points: ComplexNumber[] = [{ real: SINE_START, imaginary: 0 }];
    let real = SINE_START;
    let imaginary = 0;

    for (let steps = 0; steps < maxSteps; steps++) {
      const up = Math.exp(imaginary);
      const down = 1 / up;
      const sineReal = (Math.sin(real) * (up + down)) / 2;
      const sineImaginary = (Math.cos(real) * (up - down)) / 2;
      real = point.real * sineReal - point.imaginary * sineImaginary;
      imaginary = point.real * sineImaginary + point.imaginary * sineReal;
      points.push({ real, imaginary });

      if (Math.abs(imaginary) > SINE_ESCAPE_HEIGHT) break;
    }

    return points;
  },
};
