# Options and methods

## createAssetStream

| Option | Default | Meaning |
|---|---|---|
| `requestGrant` | Required | Asks your server for access. Use `httpGrant` or [your own function](grants_and_edge.md#your-own-function) |
| `maxActive` | `10` | Downloads at once, counting those waiting for a grant |
| `edge` | None | `{ url, deliver }`, where `deliver` is `"proxy"` (default) or `"url"` |
| `store` | `memoryStore()` | Where finished files are kept |
| `onEvents` | None | Handlers by event name, and `any` for all of them |
| `maxRetries` | `5` | Tries in a row without a new byte before a download fails |
| `retryBase` | `500` | First wait before a retry, in ms. It doubles each time, up to 30 seconds |
| `progressEvery` | `100` | Least time between two progress events of one file, in ms |
| `fetch` | The browser's | Replaces it, for example in tests |

## httpGrant

| Option | Default | Meaning |
|---|---|---|
| `url` | Required | Your grants endpoint |
| `headers` | None | Extra headers, or a function that returns them for each request |
| `credentials` | `"same-origin"` | As in `fetch`. Use `"include"` when the endpoint is on another domain and needs cookies |
| `fetch` | The browser's | Replaces it |

```ts
httpGrant({ url: "/assets/grants", headers: () => ({ "x-csrf-token": csrfToken() }) });
```

## Methods

| Method | Does |
|---|---|
| `request(id, { priority, variant, force })` | Returns a promise of a `Blob`. Asking twice shares one download |
| `setPriority(id, priority)` | Raises or lowers it. `undefined` removes it |
| `setMaxActive(count)` | Pauses the lowest ranked when there are too many. `0` pauses everything |
| `cancel(id)` | Stops the download and rejects its promise |
| `clear()` | Cancels everything and empties the store |
| `subscribe(listener)` | Calls it for each event. Returns a function that ends it |
| `getView()` | The state of every download, as plain data |

A variant has an id of its own, `assetKey("photo-7", "thumb")`, which is `"photo-7:thumb"`. Events, the view, `setPriority` and `cancel` use it.
