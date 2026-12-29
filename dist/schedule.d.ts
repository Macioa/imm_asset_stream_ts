/**
 * Decides which downloads should be active now. Any priority beats none, a higher number goes
 * first, and a tie never pauses a running download.
 *
 * @module src/schedule
 * @example
 * ```ts
 * import { plan } from "./schedule.ts";
 * const { start, pause } = plan(entries, { maxActive: 10, now: Date.now() });
 * ```
 */
import type { Entries, StreamEntry } from "./types.ts";
type Ranked = Pick<StreamEntry, "status" | "priority" | "order" | "ready" | "retryAt">;
declare const compare: (a: Ranked, b: Ranked) => number;
/** The ids to pause and the ids to start, most important first */
declare const plan: (entries: Entries, { maxActive, now }: {
    maxActive: number;
    now: number;
}) => {
    pause: string[];
    start: string[];
};
declare const isPriority: (priority: number | undefined) => boolean;
/** The higher of two priorities, where any priority beats none */
declare const higher: (a: number | undefined, b: number | undefined) => number | undefined;
export { compare, higher, isPriority, plan };
