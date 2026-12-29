# Events and state

## Events

| Event | Also holds |
|---|---|
| `queued`, `prioritized` | `priority` |
| `started` | |
| `resumed` | `bytesLoaded` |
| `progress` | `bytesLoaded`, `size`, `revision`, `etag` |
| `paused` | `bytesLoaded`, and `retryAt` when it waits after a lost connection |
| `restarted` | |
| `done` | `size`, and `stored`, which is false when the store couldn't keep the file |
| `failed` | `error` |
| `cancelled` | |
| `cleared` | |

All but `cleared` hold an `id`. A handler that throws doesn't stop a download.

```ts
createAssetStream({
  requestGrant,
  onEvents: {
    done: ({ id }) => console.log(id, "is ready"),
    failed: ({ id, error }) => console.warn(id, error.code),
  },
});
```

## The view

```ts
assets.getView()["photo-7"];
// { status: "active", priority: null, bytesLoaded: 524288, size: 1048576,
//   progress: 0.5, revision: "01jga7", etag: "\"9b2c\"", error: null }
```

`status` is `queued`, `active`, `paused`, `done` or `failed`. `getView()` returns the same object until something changes.

## Redux

`reduceView` builds the same view from events, so the slice is short. It belongs in your app.

```ts
import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { emptyView, reduceView, type AssetEvent } from "imm_asset_stream_ts";

const slice = createSlice({
  name: "assets",
  initialState: emptyView,
  reducers: {
    assetEvent: (view, { payload }: PayloadAction<AssetEvent>) => reduceView(view, payload),
  },
});

export const { assetEvent } = slice.actions;
```

The files themselves stay outside Redux. `assets.request(id)` returns a finished one without a download.
