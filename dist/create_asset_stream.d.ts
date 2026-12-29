import type { AssetStream, AssetStreamOptions } from "./types.ts";
/** The id of an asset's variant in events, the view and the control functions */
declare const assetKey: (assetId: string, variant?: string) => string;
declare const createAssetStream: ({ requestGrant, maxActive, edge, store, onEvents, maxRetries, retryBase, progressEvery, fetch: send, }: AssetStreamOptions) => AssetStream;
export { assetKey, createAssetStream };
