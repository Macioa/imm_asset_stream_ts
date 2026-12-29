/**
 * How long to wait before trying again: twice as long each time, up to 30 seconds, with some
 * randomness so many clients don't return at once.
 *
 * @module src/retry
 * @example
 * ```ts
 * import { retryDelay } from "./retry.ts";
 * retryDelay(2, { base: 500 }); // between 1000 and 2000
 * ```
 */
const LONGEST = 30_000;

const retryDelay = (attempt: number, { base = 500, random = Math.random() } = {}) =>
  Math.min(base * 2 ** attempt, LONGEST) * (0.5 + random / 2);

export { retryDelay };
