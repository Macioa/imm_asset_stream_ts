import type { SharedState } from "./state.ts";
import type { AssetStreamOptions } from "./types.ts";
type RunOptions = Required<Pick<AssetStreamOptions, "requestGrant" | "store" | "maxRetries" | "retryBase" | "progressEvery" | "fetch">> & Pick<AssetStreamOptions, "edge">;
type Run = {
    /** Calls schedule when its place is free, and when a retry is due */
    start: (id: string, schedule: () => void) => Promise<void>;
    pause: (id: string, retryAt?: number | null) => void;
};
declare const createRun: ({ get, change, emit, nextNumber }: SharedState, { requestGrant, edge, store, maxRetries, retryBase, progressEvery, fetch: send }: RunOptions) => Run;
export { createRun };
export type { Run };
