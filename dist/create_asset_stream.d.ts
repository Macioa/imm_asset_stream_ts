/**
 * The download manager: the controls an app uses, the queue that decides which downloads are active,
 * and the runs that fetch them, all on one shared state.
 *
 * @module src/create_asset_stream
 * @example
 * ```ts
 * import { createAssetStream, httpGrant } from "imm_asset_stream_ts";
 * const assets = createAssetStream({ requestGrant: httpGrant({ url: "/api/assets/grants" }) });
 * const blob = await assets.request("report-42", { priority: 1.5 });
 * ```
 */
import { assetKey } from "./controls.ts";
import type { AssetStream, AssetStreamOptions } from "./types.ts";
declare const createAssetStream: ({ requestGrant, maxActive, edge, store, onEvents, maxRetries, retryBase, progressEvery, fetch, }: AssetStreamOptions) => AssetStream;
export { assetKey, createAssetStream };
