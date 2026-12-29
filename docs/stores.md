# Stores

| Store | After a reload | For |
|---|---|---|
| `memoryStore()`, the default | Gone | Most apps |
| `cacheStorageStore({ namespace })` | Kept | Large files, or files opened often |

Use one namespace for each signed-in user, and call `clear()` on sign-out. Otherwise the next person on a shared browser could open the files.

A stored file is returned without asking the server. A newer version arrives only with `force: true`.

Browsers offer Cache Storage only over HTTPS and on localhost.

## Your own

```ts
const store: AssetStore = {
  get: (id) => database.get(id),
  put: (id, blob) => database.put(id, blob),
  remove: (id) => database.remove(id),
  clear: () => database.clear(),
};
```

All four return promises, and `get` gives `undefined` for a file it doesn't have. When `put` fails, for example because the disk is full, the download still succeeds.
