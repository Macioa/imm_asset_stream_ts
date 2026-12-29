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

const FRESH = {
  bytesLoaded: 0,
  etag: undefined,
  revision: undefined,
  size: undefined,
} satisfies Partial<StreamEntry>;

const createEntry = (entry: NewEntry): StreamEntry => ({
  ...FRESH,
  status: "queued",
  chunks: [],
  abortController: undefined,
  run: 0,
  attempts: 0,
  retryAt: undefined,
  reportedAt: 0,
  error: undefined,
  saved: undefined,
  ...entry,
});

/** Changes fields of one entry. An unknown id changes nothing */
const patch = (entries: Entries, id: string, fields: Partial<StreamEntry>): Entries => {
  const entry = entries.get(id);
  return entry ? new Map(entries).set(id, { ...entry, ...fields }) : entries;
};

const transition = (entries: Entries, event: AssetEvent): Entries => {
  switch (event.type) {
    case "queued":
      return patch(entries, event.id, { status: "queued", priority: event.priority ?? undefined });
    case "prioritized":
      return patch(entries, event.id, { priority: event.priority ?? undefined });
    case "started":
    case "resumed":
      return patch(entries, event.id, { status: "active", retryAt: undefined });
    case "progress":
      return patch(entries, event.id, {
        bytesLoaded: event.bytesLoaded,
        size: event.size,
        revision: event.revision,
        etag: event.etag,
      });
    case "paused":
      return patch(entries, event.id, {
        status: "paused",
        abortController: undefined,
        retryAt: event.retryAt ?? undefined,
      });
    case "restarted":
      return patch(entries, event.id, { ...FRESH, chunks: [] });
    case "done":
      return patch(entries, event.id, {
        status: "done",
        bytesLoaded: event.size,
        size: event.size,
        chunks: [],
        abortController: undefined,
        result: undefined,
      });
    case "failed":
      return patch(entries, event.id, {
        ...FRESH,
        status: "failed",
        chunks: [],
        abortController: undefined,
        result: undefined,
        error: event.error,
      });
    case "cancelled":
      return new Map([...entries].filter(([id]) => id !== event.id));
    case "cleared":
      return new Map();
  }
};

export { createEntry, patch, transition };
