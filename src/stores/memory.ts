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

const memoryStore = (): AssetStore => {
  const files = new Map<string, Blob>();

  return {
    get: async (id) => files.get(id),
    put: async (id, blob) => void files.set(id, blob),
    remove: async (id) => void files.delete(id),
    clear: async () => files.clear(),
  };
};

export { memoryStore };
