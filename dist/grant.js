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
import { assetError } from "./errors.js";
const CODES = {
    401: "unauthenticated",
    403: "forbidden",
    404: "not_found",
    409: "revision_gone",
};
const VIAS = ["s3", "edge", "server"];
const isGrant = ({ revision, etag, url, token, size, via }) => [revision, etag, url, token].every((text) => typeof text === "string") &&
    Number.isSafeInteger(size) &&
    size >= 0 &&
    VIAS.includes(via);
/** A server may give an address of its own, such as /assets/stream, which the page's address can't complete */
const absolute = (url, base) => typeof url === "string" && URL.canParse(url, base) ? new URL(url, base).href : url;
const readGrant = (body, base) => {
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
    };
    if (!isGrant(grant))
        throw assetError("invalid_grant");
    return grant;
};
const httpGrant = ({ url, headers = {}, credentials = "same-origin", fetch: send = (...args) => globalThis.fetch(...args), }) => async ({ assetId, variant, revision, signal }) => {
    const extra = typeof headers === "function" ? await headers() : headers, response = await send(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", ...extra },
        body: JSON.stringify({ asset_id: assetId, variant, revision }),
        credentials,
        signal,
    }), { ok, status } = response;
    if (!ok)
        throw assetError(CODES[status] ?? "http", { status });
    return readGrant((await response.json()), response.url);
};
export { httpGrant, readGrant };
