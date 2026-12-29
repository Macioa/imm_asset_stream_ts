# Priorities

1. A higher number goes first. Decimals are fine.
2. Any priority, even `0` or `-1`, goes before none.
3. Without a priority, or with equal ones, the first request goes first.

When every slot is taken, a file with a higher rank pauses the lowest ranked one. The paused file continues by itself when a slot is free. Equal files never pause each other.

## With `maxActive: 2`

| Step | Downloading | Paused | Waiting |
|---|---|---|---|
| `request("a")`, `request("b")` | a, b | | |
| `request("c")` | a, b | | c |
| `request("d", { priority: 1 })` | d, a | b | c |
| d finishes | a, b | | c |

## Changing one

```ts
assets.setPriority("report", 9);
assets.setPriority("report", undefined);
```

Requesting the same file again with a higher priority raises it. A lower one is ignored, so one part of a page can't slow down another. Only `setPriority` lowers it.

`NaN` and `Infinity` are refused with `invalid_priority`.
