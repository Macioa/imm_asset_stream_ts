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
import { assetError } from "./errors.js";
import { higher, isPriority } from "./schedule.js";
import { checkCap } from "./state.js";
import { createEntry } from "./transition.js";
const deferred = () => {
    const parts = {};
    parts.promise = new Promise((resolve, reject) => Object.assign(parts, { resolve, reject }));
    // A caller may listen to events only, so an unread failure is not an unhandled one
    parts.promise.catch(() => undefined);
    return parts;
};
/** The id of an asset's variant in events, the view and the control functions */
const assetKey = (assetId, variant) => variant ? `${assetId}:${variant}` : assetId;
const createControls = ({ state, listeners, get, change, emit, nextNumber }, { store, schedule }) => {
    /** A copy from an earlier visit is used without asking the server */
    const lookUp = async (id, order) => {
        const blob = await state.emptied.then(() => store.get(id)).catch(() => undefined), { order: current, status, result } = get(id) ?? {};
        if (current !== order || status !== "queued")
            return;
        change(id, { ready: true });
        if (!blob)
            return schedule();
        emit({ type: "done", id, size: blob.size, stored: true });
        result?.resolve(blob);
    }, enqueue = (assetId, { variant, priority, force = false }, result = deferred()) => {
        const id = assetKey(assetId, variant), order = nextNumber(), entry = createEntry({ assetId, variant, priority, order, ready: force, result });
        state.entries = new Map(state.entries).set(id, entry);
        emit({ type: "queued", id, priority: priority ?? null });
        void (force ? schedule() : lookUp(id, order));
        return result.promise;
    }, setPriority = (id, priority) => {
        const { priority: before, result } = get(id) ?? {};
        if (!isPriority(priority))
            throw assetError("invalid_priority");
        if (!result || before === priority)
            return;
        emit({ type: "prioritized", id, priority: priority ?? null });
        schedule();
    }, join = (id, { result, priority: before }, priority) => {
        setPriority(id, higher(before, priority));
        return result.promise;
    }, readFinished = async (assetId, options, { order }) => {
        const id = assetKey(assetId, options.variant), blob = await Promise.resolve(get(id)?.saved)
            .then(() => store.get(id))
            .catch(() => undefined);
        if (blob)
            return blob;
        // Several callers may find the file gone. Only the first one queues it again
        return get(id)?.order === order
            ? enqueue(assetId, { ...options, force: true })
            : request(assetId, options);
    }, request = (assetId, options = {}) => {
        const { priority, variant, force } = options, id = assetKey(assetId, variant), entry = get(id);
        if (!isPriority(priority))
            return Promise.reject(assetError("invalid_priority"));
        if (force) {
            entry?.abortController?.abort();
            return enqueue(assetId, options, entry?.result);
        }
        switch (entry?.status) {
            case undefined:
            case "failed":
                return enqueue(assetId, options);
            case "done":
                return readFinished(assetId, options, entry);
            default:
                return join(id, entry, priority);
        }
    }, cancel = (id) => {
        const { abortController, result } = get(id) ?? {};
        if (!result)
            return;
        emit({ type: "cancelled", id });
        abortController?.abort();
        result.reject(assetError("cancelled"));
        schedule();
    }, clear = () => {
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
