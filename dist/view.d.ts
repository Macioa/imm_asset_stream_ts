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
import type { AssetEvent, AssetView } from "./types.ts";
declare const emptyView: AssetView;
declare const reduceView: (view: AssetView, event: AssetEvent) => AssetView;
export { emptyView, reduceView };
