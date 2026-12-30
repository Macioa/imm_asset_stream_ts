/**
 * The download manager: the controls an app uses, the queue that decides which downloads are active,
 * and the runs that fetch them, all on one shared state.
 *
 * @module src/create_asset_stream
 * @example
 * ```ts
 * import { createAssetStream, httpGrant } from "imm_asset_stream_ts";
 * const assets = createAssetStream({ requestGrant: httpGrant({ url: "/api/assets/grants" }) });
 * const blob = await assets.request("report-42", { priority: 1.5 });
 * ```
 */
import { assetKey, createControls } from "./controls.ts";
import { createQueue } from "./queue.ts";
import { createRun } from "./run.ts";
import { createState } from "./state.ts";
import { memoryStore } from "./stores/memory.ts";
import type { AssetStream, AssetStreamOptions } from "./types.ts";

const createAssetStream = ({
  requestGrant,
  maxActive = 10,
  edge,
  store = memoryStore(),
  onEvents = {},
  maxRetries = 5,
  retryBase = 500,
  progressEvery = 100,
  fetch = (...args) => globalThis.fetch(...args),
}: AssetStreamOptions): AssetStream => {
  const shared = createState({ maxActive, onEvents }),
    run = createRun(shared, {
      requestGrant,
      edge,
      store,
      maxRetries,
      retryBase,
      progressEvery,
      fetch,
    }),
    schedule = createQueue(shared, run);

  return createControls(shared, { store, schedule });
};

export { assetKey, createAssetStream };
