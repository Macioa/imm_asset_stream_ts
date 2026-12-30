# imm_asset_stream_ts

Download private files in the browser: by priority, a few at a time, and resumed where they stopped.

```bash
npm install github:Macioa/imm_asset_stream_ts#v1.0.0
```

## Set up

```ts
import { createAssetStream, httpGrant } from "imm_asset_stream_ts";

const assets = createAssetStream({
  requestGrant: httpGrant({ url: "/assets/grants" }),
});
```

## Show a file

```ts
const photo = await assets.request("photo-7");
image.src = URL.createObjectURL(photo);
```

## Put one ahead of the rest

```ts
assets.request("gallery-1");
assets.request("gallery-2");
assets.request("hero", { priority: 5 });
assets.request("banner", { priority: 5.5 }); // before hero
```

## Get a smaller version

```ts
const thumb = await assets.request("photo-7", { variant: "thumb" });
```

## Download a finished file again

```ts
await assets.request("photo-7"); // no network, returns the finished file
await assets.request("photo-7", { force: true });
```

## Download fewer at once

```ts
assets.setMaxActive(3); // default 10
```

## Stop

```ts
assets.cancel("photo-7");
await assets.clear(); // on sign-out: stops everything and removes the files
```

## Show progress

```ts
assets.subscribe(() => {
  bar.value = assets.getView()["photo-7"]?.progress ?? 0; // 0 to 1
});
```

## Use it in React

```ts
const view = useSyncExternalStore(assets.subscribe, assets.getView);
```

## Keep the state in Redux

```ts
createAssetStream({
  requestGrant,
  onEvents: { any: (event) => store.dispatch(assetEvent(event)) },
});
```

`assetEvent` comes from a [short slice](docs/state.md#redux).

## Keep files after a reload

```ts
createAssetStream({
  requestGrant,
  store: cacheStorageStore({ namespace: user.id }),
});
```

## Check access at the edge

```ts
createAssetStream({
  requestGrant,
  edge: { url: "https://assets.example.com" },
});
```

## Handle a refusal

```ts
try {
  await assets.request("photo-7");
} catch (error) {
  if (isAssetError(error) && error.code === "unauthenticated") signIn();
}
```

## More

| Page | About |
|---|---|
| [Options](docs/options.md) | Every option and method |
| [Priorities](docs/priorities.md) | Who goes first, and who is paused |
| [Resuming](docs/resuming.md) | After a pause or a lost connection |
| [Events and state](docs/state.md) | Events, the view and Redux |
| [Stores](docs/stores.md) | Where finished files are kept |
| [Grants and the edge](docs/grants_and_edge.md) | What the server must answer |
| [Errors](docs/errors.md) | Error codes |
| [Limits](docs/limits.md) | Connections, memory and reloads |
| [Development](docs/development.md) | Tests and checks |

The server side is `imm_asset_stream_ex`, but any server that gives the same answers works.
