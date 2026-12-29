/**
 * Turns a grant into the request that fetches its bytes, from S3, an edge function or the server.
 *
 * The token never goes to S3, which refuses a request with two kinds of sign-in. Answers are never
 * cached by the browser, because every asset behind an edge shares one address.
 *
 * @module src/edge
 * @example
 * ```ts
 * import { streamRequest } from "./edge.ts";
 * const { url, init } = streamRequest(grant, { offset: 1024 });
 * ```
 */
import type { EdgeOptions, Grant } from "./types.ts";
type Prepared = {
    url: string;
    init: RequestInit;
};
type StreamOptions = {
    offset: number;
    edge?: EdgeOptions;
    signedUrl?: string;
};
/** Set when the edge must be asked for the signed URL first */
declare const urlRequest: (grant: Grant, edge?: EdgeOptions) => Prepared | undefined;
/** `signedUrl` is the address the edge gave, when it was asked for one */
declare const streamRequest: (grant: Grant, { offset, edge, signedUrl }: StreamOptions) => Prepared;
export { streamRequest, urlRequest };
