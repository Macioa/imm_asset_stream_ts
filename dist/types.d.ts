/**
 * The types shared by every module and by the app.
 *
 * @module src/types
 * @example
 * ```ts
 * import type { AssetEvent, Grant } from "imm_asset_stream_ts";
 * ```
 */
type AssetId = string;
type AssetErrorCode = "cancelled" | "forbidden" | "http" | "invalid_grant" | "invalid_option" | "invalid_priority" | "network" | "not_found" | "revision_gone" | "size_mismatch" | "unauthenticated";
type AssetErrorData = {
    code: AssetErrorCode;
    message: string;
    status: number | null;
};
type AssetError = Error & AssetErrorData;
/** The server's answer to "may I download this" */
type Grant = {
    assetId: AssetId;
    variant: string;
    revision: string;
    etag: string;
    size: number;
    contentType: string;
    resumable: boolean;
    via: "s3" | "edge" | "server";
    url: string;
    token: string;
    expiresAt: string;
};
type GrantRequest = {
    assetId: AssetId;
    variant?: string;
    /** Set on resume, so the same file is continued */
    revision?: string;
    signal: AbortSignal;
};
type RequestGrant = (request: GrantRequest) => Promise<Grant>;
type EdgeOptions = {
    url: string;
    deliver?: "proxy" | "url";
};
type AssetStatus = "queued" | "active" | "paused" | "done" | "failed";
type Deferred<T> = {
    promise: Promise<T>;
    resolve: (value: T) => void;
    reject: (reason: unknown) => void;
};
type Chunk = Uint8Array<ArrayBuffer>;
type StreamEntry = {
    status: AssetStatus;
    priority: number | undefined;
    bytesLoaded: number;
    etag: string | undefined;
    chunks: Chunk[];
    abortController: AbortController | undefined;
    assetId: AssetId;
    variant: string | undefined;
    /** Arrival number, for first come first served */
    order: number;
    /** Changes on each start, so late bytes from an old run are ignored */
    run: number;
    /** False while the store is asked for a copy from an earlier visit */
    ready: boolean;
    revision: string | undefined;
    size: number | undefined;
    attempts: number;
    retryAt: number | undefined;
    reportedAt: number;
    error: AssetErrorData | undefined;
    /** What callers wait on. Dropped once done, so the store alone holds the bytes */
    result: Deferred<Blob> | undefined;
    /** Settles when the store has the finished file */
    saved: Promise<void> | undefined;
};
type Entries = ReadonlyMap<string, StreamEntry>;
/** Plain data only, so an event can be dispatched to any store */
type AssetEvent = {
    type: "queued";
    id: string;
    priority: number | null;
} | {
    type: "prioritized";
    id: string;
    priority: number | null;
} | {
    type: "started";
    id: string;
} | {
    type: "resumed";
    id: string;
    bytesLoaded: number;
} | {
    type: "progress";
    id: string;
    bytesLoaded: number;
    size: number;
    revision: string;
    etag: string;
} | {
    type: "paused";
    id: string;
    bytesLoaded: number;
    retryAt: number | null;
} | {
    type: "restarted";
    id: string;
} | {
    type: "done";
    id: string;
    size: number;
    stored: boolean;
} | {
    type: "failed";
    id: string;
    error: AssetErrorData;
} | {
    type: "cancelled";
    id: string;
} | {
    type: "cleared";
};
type Listener = (event: AssetEvent) => void;
type OnEvents = {
    [Type in AssetEvent["type"]]?: (event: Extract<AssetEvent, {
        type: Type;
    }>) => void;
} & {
    any?: Listener;
};
type AssetViewEntry = {
    status: AssetStatus;
    priority: number | null;
    bytesLoaded: number;
    size: number | null;
    progress: number;
    revision: string | null;
    etag: string | null;
    error: AssetErrorData | null;
};
type AssetView = Readonly<Record<string, AssetViewEntry>>;
/** Where finished files are kept */
type AssetStore = {
    get: (id: string) => Promise<Blob | undefined>;
    put: (id: string, blob: Blob) => Promise<void>;
    remove: (id: string) => Promise<void>;
    clear: () => Promise<void>;
};
type AssetStreamOptions = {
    requestGrant: RequestGrant;
    maxActive?: number;
    edge?: EdgeOptions;
    store?: AssetStore;
    onEvents?: OnEvents;
    /** Tries in a row without a new byte before a download fails */
    maxRetries?: number;
    /** First wait before a retry, in milliseconds. It doubles each time */
    retryBase?: number;
    /** Least time between two progress events of one asset, in milliseconds */
    progressEvery?: number;
    fetch?: typeof fetch;
};
type RequestOptions = {
    priority?: number;
    variant?: string;
    force?: boolean;
};
type AssetStream = {
    request: (assetId: AssetId, options?: RequestOptions) => Promise<Blob>;
    setPriority: (id: string, priority: number | undefined) => void;
    setMaxActive: (maxActive: number) => void;
    cancel: (id: string) => void;
    clear: () => Promise<void>;
    subscribe: (listener: Listener) => () => void;
    getView: () => AssetView;
};
export type { AssetError, AssetErrorCode, AssetErrorData, AssetEvent, AssetId, AssetStatus, AssetStore, AssetStream, AssetStreamOptions, AssetView, AssetViewEntry, Chunk, Deferred, EdgeOptions, Entries, Grant, GrantRequest, Listener, OnEvents, RequestGrant, RequestOptions, StreamEntry, };
