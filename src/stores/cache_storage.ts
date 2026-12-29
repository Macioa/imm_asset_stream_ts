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

/** Cache Storage files everything under an address. This one is never requested */
const address = (id: string) => `https://imm-asset-stream.invalid/${encodeURIComponent(id)}`;

const cacheStorageStore = ({ namespace }: { namespace: string }): AssetStore => {
  const name = `imm_asset_stream:${namespace}`;

  return {
    get: async (id) => (await (await caches.open(name)).match(address(id)))?.blob(),
    put: async (id, blob) => (await caches.open(name)).put(address(id), new Response(blob)),
    remove: async (id) => void (await (await caches.open(name)).delete(address(id))),
    clear: async () => void (await caches.delete(name)),
  };
};

export { cacheStorageStore };
