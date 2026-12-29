/**
 * Keeps finished files in the browser's Cache Storage, so they survive a reload. Use one namespace
 * per signed-in user, so nobody reads another's files on a shared browser.
 *
 * @module src/stores/cache_storage
 * @example
 * ```ts
 * import { cacheStorageStore, createAssetStream } from "imm_asset_stream_ts";
 * createAssetStream({ requestGrant, store: cacheStorageStore({ namespace: user.id }) });
 * ```
 */
import type { AssetStore } from "../types.ts";
declare const cacheStorageStore: ({ namespace }: {
    namespace: string;
}) => AssetStore;
export { cacheStorageStore };
