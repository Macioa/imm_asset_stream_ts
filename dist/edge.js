const rangeHeaders = ({ etag }, offset) => offset > 0 ? { range: `bytes=${offset}-`, "if-match": etag } : {};
const authorization = ({ token }) => ({ authorization: `Bearer ${token}` });
const prepared = (url, headers) => ({
    url,
    init: { headers, credentials: "omit", cache: "no-store" },
});
/** Set when the edge must be asked for the signed URL first */
const urlRequest = (grant, edge) => edge?.deliver === "url" ? prepared(edge.url, authorization(grant)) : undefined;
/** `signedUrl` is the address the edge gave, when it was asked for one */
const streamRequest = (grant, { offset, edge, signedUrl }) => {
    const range = rangeHeaders(grant, offset);
    if (signedUrl)
        return prepared(signedUrl, range);
    if (!edge && grant.via === "s3")
        return prepared(grant.url, range);
    return prepared(edge?.url ?? grant.url, { ...range, ...authorization(grant) });
};
export { streamRequest, urlRequest };
