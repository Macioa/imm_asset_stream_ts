/**
 * What an app can ask of the manager: request a file, change its priority, cancel it, or clear
 * everything.
 *
 * @module src/controls
 * @example
 * ```ts
 * import { createControls } from "./controls.ts";
 * const { request, cancel } = createControls(shared, { store, schedule });
 * const blob = await request("report-42", { priority: 1.5 });
 * ```
 */
import { assetError } from "./errors.ts";
import { higher, isPriority } from "./schedule.ts";
import { checkCap } from "./state.ts";
import type { SharedState } from "./state.ts";
import { createEntry } from "./transition.ts";
import type { AssetStore, AssetStream, Deferred, RequestOptions, StreamEntry } from "./types.ts";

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

const createControls = (
  { state, listeners, get, change, emit, nextNumber }: SharedState,
  { store, schedule }: { store: AssetStore; schedule: () => void },
): AssetStream => {
  /** A copy from an earlier visit is used without asking the server */
  const lookUp = async (id: string, order: number) => {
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

export { assetKey, createControls };
