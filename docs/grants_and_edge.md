# Grants and the edge

A grant is the server's permission to download one file for a short time.

## What the server answers

`httpGrant` sends a `POST`, with `revision` only when it resumes:

```json
{ "asset_id": "photo-7", "variant": "thumb", "revision": "01jga7" }
```

The answer:

```json
{
  "asset_id": "photo-7",
  "variant": "thumb",
  "revision": "01jga7",
  "etag": "\"9b2c\"",
  "size": 1048576,
  "content_type": "image/jpeg",
  "resumable": true,
  "via": "s3",
  "url": "https://bucket.s3.amazonaws.com/...",
  "token": "v4.public...",
  "expires_at": "2026-12-29T12:05:00Z"
}
```

Refusals are 401, 403, 404, and 409 when that revision is gone. `via` is `s3`, `edge` or `server`.

## Your own function

```ts
createAssetStream({
  requestGrant: ({ assetId, variant, revision, signal }) =>
    api.grant({ assetId, variant, revision }, { signal }),
});
```

It returns the same fields in camelCase, as the `Grant` type.

## Where the bytes come from

| Setting | After the grant |
|---|---|
| No `edge` | Reads the grant's `url` |
| `edge: { url }` | Sends the token to the edge, which checks it and sends the bytes |
| `edge: { url, deliver: "url" }` | Sends the token to the edge, which checks it and returns the signed URL to read |

The token goes only to your server and the edge, as `Authorization: Bearer`. It is never sent to S3.

## Files on another domain

They need CORS rules there. `imm_asset_stream_ex` lists them for S3 and the edge.

The rules must expose `Content-Range`. Without it files still download, but each one that is paused or loses its connection starts over from zero. The console says so when it happens.
