/**
 * A plain picture of every download, built from events. It can be kept in Redux or any other store.
 *
 * @module src/view
 * @example
 * ```ts
 * import { emptyView, reduceView } from "imm_asset_stream_ts";
 * const view = events.reduce(reduceView, emptyView);
 * view["report-42"]?.progress; // 0.5
 * ```
 */
import type { AssetEvent, AssetView, AssetViewEntry } from "./types.ts";

const emptyView: AssetView = {};

const FRESH = { bytesLoaded: 0, size: null, progress: 0, revision: null, etag: null };

const NEW_ENTRY: AssetViewEntry = { status: "queued", priority: null, error: null, ...FRESH };

const portion = (bytesLoaded: number, size: number) => (size === 0 ? 1 : bytesLoaded / size);

const change = (view: AssetView, id: string, fields: Partial<AssetViewEntry>): AssetView => ({
  ...view,
  [id]: { ...(view[id] ?? NEW_ENTRY), ...fields },
});

const reduceView = (view: AssetView, event: AssetEvent): AssetView => {
  switch (event.type) {
    case "queued":
      return { ...view, [event.id]: { ...NEW_ENTRY, priority: event.priority } };
    case "prioritized":
      return change(view, event.id, { priority: event.priority });
    case "started":
    case "resumed":
      return change(view, event.id, { status: "active" });
    case "progress":
      return change(view, event.id, {
        bytesLoaded: event.bytesLoaded,
        size: event.size,
        revision: event.revision,
        etag: event.etag,
        progress: portion(event.bytesLoaded, event.size),
      });
    case "paused":
      return change(view, event.id, {
        status: "paused",
        bytesLoaded: event.bytesLoaded,
        progress: portion(event.bytesLoaded, view[event.id]?.size ?? Infinity),
      });
    case "restarted":
      return change(view, event.id, FRESH);
    case "done":
      return change(view, event.id, {
        status: "done",
        bytesLoaded: event.size,
        size: event.size,
        progress: 1,
      });
    case "failed":
      return change(view, event.id, { ...FRESH, status: "failed", error: event.error });
    case "cancelled":
      return Object.fromEntries(Object.entries(view).filter(([id]) => id !== event.id));
    case "cleared":
      return emptyView;
    default:
      return view;
  }
};

export { emptyView, reduceView };
