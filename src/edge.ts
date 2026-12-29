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

type Prepared = { url: string; init: RequestInit };
type StreamOptions = { offset: number; edge?: EdgeOptions; signedUrl?: string };

const rangeHeaders = ({ etag }: Grant, offset: number): Record<string, string> =>
  offset > 0 ? { range: `bytes=${offset}-`, "if-match": etag } : {};

const authorization = ({ token }: Grant) => ({ authorization: `Bearer ${token}` });

const prepared = (url: string, headers: Record<string, string>): Prepared => ({
  url,
  init: { headers, credentials: "omit", cache: "no-store" },
});

/** Set when the edge must be asked for the signed URL first */
const urlRequest = (grant: Grant, edge?: EdgeOptions): Prepared | undefined =>
  edge?.deliver === "url" ? prepared(edge.url, authorization(grant)) : undefined;

/** `signedUrl` is the address the edge gave, when it was asked for one */
const streamRequest = (grant: Grant, { offset, edge, signedUrl }: StreamOptions): Prepared => {
  const range = rangeHeaders(grant, offset);

  if (signedUrl) return prepared(signedUrl, range);
  if (!edge && grant.via === "s3") return prepared(grant.url, range);
  return prepared(edge?.url ?? grant.url, { ...range, ...authorization(grant) });
};

export { streamRequest, urlRequest };
