/** Seeded randomness for a replayed flight: one seed, one sequence. */
import { createRng, type Rng } from "./wander";

/** A generator of uniform numbers in [0, 1), fixed by the seed alone. */
export function seededRng(seed: number): Rng {
  return createRng(seed);
}
