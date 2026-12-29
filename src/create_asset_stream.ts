/**
 * The download manager. It holds the one map of downloads, starts and pauses them as the schedule
 * asks, and reports every change as an event.
 *
 * @module src/create_asset_stream
 * @example
 * ```ts
 * import { createAssetStream, httpGrant } from "imm_asset_stream_ts";
 * const assets = createAssetStream({ requestGrant: httpGrant({ url: "/api/assets/grants" }) });
 * const blob = await assets.request("report-42", { priority: 1.5 });
 * ```
 */
import { download, retryable } from "./download.ts";
import { assetError, errorData } from "./errors.ts";
import { retryDelay } from "./retry.ts";
import { higher, isPriority, plan } from "./schedule.ts";
import { memoryStore } from "./stores/memory.ts";
import { createEntry, patch, transition } from "./transition.ts";
import type {
  AssetError,
  AssetEvent,
  AssetStream,
  AssetStreamOptions,
  AssetView,
  Chunk,
  Deferred,
  Entries,
  Grant,
  Listener,
  RequestOptions,
  StreamEntry,
} from "./types.ts";
import { emptyView, reduceView } from "./view.ts";

type State = {
  entries: Entries;
  view: AssetView;
  maxActive: number;
  /** The last number given to an arrival or a run */
  count: number;
  /** True while a scheduling pass is waiting to happen */
  pending: boolean;
  /** Settles when the last clear has emptied the store. Until then its files must not be read */
  emptied: Promise<void>;
};

const deferred = <T>(): Deferred<T> => {
  const parts = {} as Deferred<T>;
  parts.promise = new Promise<T>((resolve, reject) => Object.assign(parts, { resolve, reject }));
  // A caller may listen to events only, so an unread failure is not an unhandled one
  parts.promise.catch(() => undefined);
  return parts;
};

/** The id of an asset's variant in events, the view and the control functions */
const assetKey = (assetId: string, variant?: string) =>
  variant ? `${assetId}:${variant}` : assetId;

const checkCap = (maxActive: number) => {
  if (Number.isInteger(maxActive) && maxActive >= 0) return maxActive;
  throw assetError("invalid_option", { message: "maxActive must be a whole number, 0 or more" });
};

/** A listener that throws must not stop a download, so its error is thrown on its own */
const tell = (listener: Listener | undefined, event: AssetEvent) => {
  try {
    listener?.(event);
  } catch (error) {
    setTimeout(() => {
      throw error;
    });
  }
};

const createAssetStream = ({
  requestGrant,
  maxActive = 10,
  edge,
  store = memoryStore(),
  onEvents = {},
  maxRetries = 5,
  retryBase = 500,
  progressEvery = 100,
  fetch: send = (...args) => globalThis.fetch(...args),
}: AssetStreamOptions): AssetStream => {
  const state: State = {
      entries: new Map(),
      view: emptyView,
      maxActive: checkCap(maxActive),
      count: 0,
      pending: false,
      emptied: Promise.resolve(),
    },
    listeners = new Set<Listener>(),
    nextNumber = () => (state.count += 1),
    get = (id: string) => state.entries.get(id),
    change = (id: string, fields: Partial<StreamEntry>) =>
      void (state.entries = patch(state.entries, id, fields)),
    emit = (event: AssetEvent) => {
      state.entries = transition(state.entries, event);
      state.view = reduceView(state.view, event);
      [onEvents[event.type] as Listener | undefined, onEvents.any, ...listeners].forEach(
        (listener) => tell(listener, event),
      );
    },
    pause = (id: string, retryAt: number | null = null) => {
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
    stumble = (id: string, error: AssetError) => {
      const { attempts = 0 } = get(id) ?? {},
        wait = Math.ceil(retryDelay(attempts, { base: retryBase }));
      if (!retryable(error) || attempts >= maxRetries) return fail(id, error);
      change(id, { attempts: attempts + 1 });
      pause(id, Date.now() + wait);
      setTimeout(schedule, wait + 1);
    },
    /** One run of one download. Everything it reports is dropped once another run took over */
    start = async (id: string) => {
      const entry = get(id) as StreamEntry,
        { assetId, variant, bytesLoaded, status } = entry,
        run = nextNumber(),
        abortController = new AbortController(),
        latest = {} as { grant: Grant },
        isCurrent = () => get(id)?.run === run && get(id)?.status === "active",
        whenCurrent =
          <Args extends unknown[]>(act: (...args: Args) => void) =>
          (...args: Args) =>
            isCurrent() ? act(...args) : undefined,
        addChunk = (chunk: Chunk) => {
          const { chunks, bytesLoaded: before } = get(id) as StreamEntry;
          chunks.push(chunk);
          change(id, { bytesLoaded: before + chunk.byteLength, attempts: 0 });
          report(id, latest.grant);
        };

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
          onChunk: whenCurrent(addChunk),
        });
        whenCurrent(() => report(id, latest.grant, { force: true }))();
        whenCurrent(() => finish(id, latest.grant))();
      } catch (error) {
        whenCurrent(() => stumble(id, error as AssetError))();
      }
      schedule();
    },
    startWaiting = (id: string) => {
      const { status } = get(id) ?? {};
      if (status === "queued" || status === "paused") void start(id);
    },
    runSchedule = () => {
      const { entries, maxActive: cap } = state,
        ids = plan(entries, { maxActive: cap, now: Date.now() });
      state.pending = false;
      ids.pause.forEach((id) => pause(id));
      ids.start.forEach(startWaiting);
    },
    /** Waits for the current code to finish, so requests made together are ranked together */
    schedule = () => {
      if (state.pending) return;
      state.pending = true;
      queueMicrotask(runSchedule);
    },
    /** A copy from an earlier visit is used without asking the server */
    lookUp = async (id: string, order: number) => {
      const blob = await state.emptied.then(() => store.get(id)).catch(() => undefined),
        { order: current, status, result } = get(id) ?? {};
      if (current !== order || status !== "queued") return;
      change(id, { ready: true });
      if (!blob) return schedule();
      emit({ type: "done", id, size: blob.size, stored: true });
      result?.resolve(blob);
    },
    enqueue = (
      assetId: string,
      { variant, priority, force = false }: RequestOptions,
      result = deferred<Blob>(),
    ) => {
      const id = assetKey(assetId, variant),
        order = nextNumber(),
        entry = createEntry({ assetId, variant, priority, order, ready: force, result });
      state.entries = new Map(state.entries).set(id, entry);
      emit({ type: "queued", id, priority: priority ?? null });
      void (force ? schedule() : lookUp(id, order));
      return result.promise;
    },
    setPriority = (id: string, priority: number | undefined) => {
      const { priority: before, result } = get(id) ?? {};
      if (!isPriority(priority)) throw assetError("invalid_priority");
      if (!result || before === priority) return;
      emit({ type: "prioritized", id, priority: priority ?? null });
      schedule();
    },
    join = (id: string, { result, priority: before }: StreamEntry, priority?: number) => {
      setPriority(id, higher(before, priority));
      return (result as Deferred<Blob>).promise;
    },
    readFinished = async (assetId: string, options: RequestOptions, { order }: StreamEntry) => {
      const id = assetKey(assetId, options.variant),
        blob = await Promise.resolve(get(id)?.saved)
          .then(() => store.get(id))
          .catch(() => undefined);
      if (blob) return blob;
      // Several callers may find the file gone. Only the first one queues it again
      return get(id)?.order === order
        ? enqueue(assetId, { ...options, force: true })
        : request(assetId, options);
    },
    request = (assetId: string, options: RequestOptions = {}): Promise<Blob> => {
      const { priority, variant, force } = options,
        id = assetKey(assetId, variant),
        entry = get(id);

      if (!isPriority(priority)) return Promise.reject(assetError("invalid_priority"));
      if (force) {
        entry?.abortController?.abort();
        return enqueue(assetId, options, entry?.result);
      }

      switch (entry?.status) {
        case undefined:
        case "failed":
          return enqueue(assetId, options);
        case "done":
          return readFinished(assetId, options, entry as StreamEntry);
        default:
          return join(id, entry as StreamEntry, priority);
      }
    },
    cancel = (id: string) => {
      const { abortController, result } = get(id) ?? {};
      if (!result) return;
      emit({ type: "cancelled", id });
      abortController?.abort();
      result.reject(assetError("cancelled"));
      schedule();
    },
    clear = () => {
      const stopped = [...state.entries.values()];
      emit({ type: "cleared" });
      stopped.forEach(({ abortController, result }) => {
        abortController?.abort();
        result?.reject(assetError("cancelled"));
      });
      // A file still being saved would otherwise appear after the store was emptied
      state.emptied = Promise.all(stopped.map(({ saved }) => saved)).then(() => store.clear());
      // Its caller gets the error. Later requests then download again instead of reading old files
      state.emptied.catch(() => undefined);
      return state.emptied;
    };

  return {
    request,
    setPriority,
    cancel,
    clear,
    setMaxActive: (next) => {
      state.maxActive = checkCap(next);
      schedule();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getView: () => state.view,
  };
};

export { assetKey, createAssetStream };
