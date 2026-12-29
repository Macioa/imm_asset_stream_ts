/**
 * Moves the map of downloads from one state to the next. Every function returns a new map.
 *
 * @module src/transition
 * @example
 * ```ts
 * import { transition } from "./transition.ts";
 * const next = transition(entries, { type: "started", id: "report-42" });
 * ```
 */
import type { AssetEvent, Deferred, Entries, StreamEntry } from "./types.ts";
type NewEntry = Pick<StreamEntry, "assetId" | "variant" | "priority" | "order" | "ready"> & {
    result: Deferred<Blob>;
};
declare const createEntry: (entry: NewEntry) => StreamEntry;
/** Changes fields of one entry. An unknown id changes nothing */
declare const patch: (entries: Entries, id: string, fields: Partial<StreamEntry>) => Entries;
declare const transition: (entries: Entries, event: AssetEvent) => Entries;
export { createEntry, patch, transition };
