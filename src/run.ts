/**
 * One run of one download, from its start or resume until it is finished, paused, retried later or
 * failed.
 *
 * @module src/run
 * @example
 * ```ts
 * import { createRun } from "./run.ts";
 * const { start, pause } = createRun(shared, { requestGrant, store, fetch, maxRetries, retryBase, progressEvery });
 * await start("report-42", schedule);
 * ```
 */
import { download, retryable } from "./download.ts";
import { errorData } from "./errors.ts";
import { retryDelay } from "./retry.ts";
import type { SharedState } from "./state.ts";
import type { AssetError, AssetStreamOptions, Chunk, Grant, StreamEntry } from "./types.ts";

type RunOptions = Required<
  Pick<
    AssetStreamOptions,
    "requestGrant" | "store" | "maxRetries" | "retryBase" | "progressEvery" | "fetch"
  >
> &
  Pick<AssetStreamOptions, "edge">;

type Run = {
  /** Calls schedule when its place is free, and when a retry is due */
  start: (id: string, schedule: () => void) => Promise<void>;
  pause: (id: string, retryAt?: number | null) => void;
};

const createRun = (
  { get, change, emit, nextNumber }: SharedState,
  { requestGrant, edge, store, maxRetries, retryBase, progressEvery, fetch: send }: RunOptions,
): Run => {
  const pause = (id: string, retryAt: number | null = null) => {
      const { abortController, bytesLoaded = 0, status } = get(id) ?? {};
      if (status !== "active") return;
      emit({ type: "paused", id, bytesLoaded, retryAt });
      abortController?.abort();
    },
    report = (id: string, { size, revision, etag }: Grant, { force = false } = {}) => {
      const { bytesLoaded = 0, reportedAt = 0 } = get(id) ?? {},
        now = Date.now();
      if (!force && now - reportedAt < progressEvery) return;
      change(id, { reportedAt: now });
      emit({ type: "progress", id, bytesLoaded, size, revision, etag });
    },
    addChunk = (id: string, grant: Grant, chunk: Chunk) => {
      const { chunks, bytesLoaded } = get(id) as StreamEntry;
      chunks.push(chunk);
      change(id, { bytesLoaded: bytesLoaded + chunk.byteLength, attempts: 0 });
      report(id, grant);
    },
    finish = (id: string, { contentType, size }: Grant) => {
      const { chunks = [], result } = get(id) ?? {},
        blob = new Blob(chunks, { type: contentType });
      // A full or blocked store only means the file is downloaded again next time
      change(id, { saved: store.put(id, blob).catch(() => undefined) });
      emit({ type: "done", id, size, stored: false });
      result?.resolve(blob);
    },
    fail = (id: string, error: AssetError) => {
      const { result } = get(id) ?? {};
      emit({ type: "failed", id, error: errorData(error) });
      result?.reject(error);
    },
    retryOrFail = (id: string, error: AssetError, schedule: () => void) => {
      const { attempts = 0 } = get(id) ?? {},
        wait = Math.ceil(retryDelay(attempts, { base: retryBase }));
      if (!retryable(error) || attempts >= maxRetries) return fail(id, error);
      change(id, { attempts: attempts + 1 });
      pause(id, Date.now() + wait);
      setTimeout(schedule, wait + 1);
    },
    /** Everything a run reports is dropped once another run took over */
    start = async (id: string, schedule: () => void) => {
      const entry = get(id) as StreamEntry,
        { assetId, variant, bytesLoaded, status } = entry,
        run = nextNumber(),
        abortController = new AbortController(),
        latest = {} as { grant: Grant },
        isCurrent = () => get(id)?.run === run && get(id)?.status === "active",
        whenCurrent =
          <Args extends unknown[]>(act: (...args: Args) => void) =>
          (...args: Args) =>
            isCurrent() ? act(...args) : undefined;

      change(id, { run, abortController });
      emit(status === "queued" ? { type: "started", id } : { type: "resumed", id, bytesLoaded });
      // An event handler may have cancelled or paused it
      if (!isCurrent()) return;

      try {
        await download({
          assetId,
          variant,
          requestGrant,
          edge,
          fetch: send,
          signal: abortController.signal,
          position: () => get(id) ?? entry,
          onRestart: whenCurrent(() => emit({ type: "restarted", id })),
          onAccept: whenCurrent((grant: Grant) => {
            latest.grant = grant;
            report(id, grant, { force: true });
          }),
          onChunk: whenCurrent((chunk: Chunk) => addChunk(id, latest.grant, chunk)),
        });
        whenCurrent(() => report(id, latest.grant, { force: true }))();
        whenCurrent(() => finish(id, latest.grant))();
      } catch (error) {
        whenCurrent(() => retryOrFail(id, error as AssetError, schedule))();
      }
      schedule();
    };

  return { start, pause };
};

export { createRun };
export type { Run };
