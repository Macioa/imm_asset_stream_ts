/**
 * Keeps finished files in memory until the page closes.
 *
 * @module src/stores/memory
 * @example
 * ```ts
 * import { createAssetStream, memoryStore } from "imm_asset_stream_ts";
 * createAssetStream({ requestGrant, store: memoryStore() });
 * ```
 */
import type { AssetStore } from "../types.ts";
declare const memoryStore: () => AssetStore;
export { memoryStore };
