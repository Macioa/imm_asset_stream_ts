/**
 * Asks the server for a grant over HTTP.
 *
 * @module src/grant
 * @example
 * ```ts
 * import { createAssetStream, httpGrant } from "imm_asset_stream_ts";
 * createAssetStream({ requestGrant: httpGrant({ url: "/api/assets/grants" }) });
 * ```
 */
import { assetError } from "./errors.ts";
import type { AssetErrorCode, Grant, RequestGrant } from "./types.ts";

type ExtraHeaders = Record<string, string>;

type HttpGrantOptions = {
  url: string;
  /** Extra headers, or a function that returns them for each request */
  headers?: ExtraHeaders | (() => ExtraHeaders | Promise<ExtraHeaders>);
  credentials?: RequestCredentials;
  fetch?: typeof fetch;
};

const CODES: Record<number, AssetErrorCode> = {
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  409: "revision_gone",
};

const VIAS = ["s3", "edge", "server"];

const isGrant = ({ revision, etag, url, token, size, via }: Grant) =>
  [revision, etag, url, token].every((text) => typeof text === "string") &&
  Number.isSafeInteger(size) &&
  size >= 0 &&
  VIAS.includes(via);

/** A server may give an address of its own, such as /assets/stream, which the page's address can't complete */
const absolute = (url: unknown, base: string) =>
  typeof url === "string" && URL.canParse(url, base) ? new URL(url, base).href : url;

const readGrant = (body: Record<string, unknown>, base: string): Grant => {
  const grant = {
    assetId: body.asset_id,
    variant: body.variant,
    revision: body.revision,
    etag: body.etag,
    size: body.size,
    contentType: body.content_type ?? "",
    resumable: body.resumable !== false,
    via: body.via,
    url: absolute(body.url, base),
    token: body.token,
    expiresAt: body.expires_at,
  } as Grant;

  if (!isGrant(grant)) throw assetError("invalid_grant");
  return grant;
};

const httpGrant =
  ({
    url,
    headers = {},
    credentials = "same-origin",
    fetch: send = (...args) => globalThis.fetch(...args),
  }: HttpGrantOptions): RequestGrant =>
  async ({ assetId, variant, revision, signal }) => {
    const extra = typeof headers === "function" ? await headers() : headers,
      response = await send(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", ...extra },
        body: JSON.stringify({ asset_id: assetId, variant, revision }),
        credentials,
        signal,
      }),
      { ok, status } = response;

    if (!ok) throw assetError(CODES[status] ?? "http", { status });
    return readGrant((await response.json()) as Record<string, unknown>, response.url);
  };

export { httpGrant, readGrant };
export type { HttpGrantOptions };
