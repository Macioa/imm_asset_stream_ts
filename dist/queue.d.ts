/**
 * Starts and pauses runs so that the most important downloads are the active ones.
 *
 * @module src/queue
 * @example
 * ```ts
 * import { createQueue } from "./queue.ts";
 * const schedule = createQueue(shared, createRun(shared, options));
 * schedule();
 * ```
 */
import type { Run } from "./run.ts";
import type { SharedState } from "./state.ts";
declare const createQueue: ({ state, get }: SharedState, { start, pause }: Run) => () => void;
export { createQueue };
