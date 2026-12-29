import type { AssetError, Chunk, EdgeOptions, Grant, RequestGrant, StreamEntry } from "./types.ts";
type Position = Pick<StreamEntry, "bytesLoaded" | "revision" | "etag">;
type Download = {
    assetId: string;
    variant?: string;
    requestGrant: RequestGrant;
    fetch: typeof fetch;
    edge?: EdgeOptions;
    signal: AbortSignal;
    /** Where the download stands now */
    position: () => Position;
    onAccept: (grant: Grant) => void;
    onChunk: (chunk: Chunk) => void;
    /** The bytes so far belong to another file and must go */
    onRestart: () => void;
};
declare const retryable: ({ code, status }: AssetError) => boolean;
declare const download: (job: Download) => Promise<void>;
export { download, retryable };
