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
import { download, retryable } from "./download.js";
import { assetError, errorData } from "./errors.js";
import { retryDelay } from "./retry.js";
import { higher, isPriority, plan } from "./schedule.js";
import { memoryStore } from "./stores/memory.js";
import { createEntry, patch, transition } from "./transition.js";
import { emptyView, reduceView } from "./view.js";
const deferred = () => {
    const parts = {};
    parts.promise = new Promise((resolve, reject) => Object.assign(parts, { resolve, reject }));
    // A caller may listen to events only, so an unread failure is not an unhandled one
    parts.promise.catch(() => undefined);
    return parts;
};
/** The id of an asset's variant in events, the view and the control functions */
const assetKey = (assetId, variant) => variant ? `${assetId}:${variant}` : assetId;
const checkCap = (maxActive) => {
    if (Number.isInteger(maxActive) && maxActive >= 0)
        return maxActive;
    throw assetError("invalid_option", { message: "maxActive must be a whole number, 0 or more" });
};
/** A listener that throws must not stop a download, so its error is thrown on its own */
const tell = (listener, event) => {
    try {
        listener?.(event);
    }
    catch (error) {
        setTimeout(() => {
            throw error;
        });
    }
};
const createAssetStream = ({ requestGrant, maxActive = 10, edge, store = memoryStore(), onEvents = {}, maxRetries = 5, retryBase = 500, progressEvery = 100, fetch: send = (...args) => globalThis.fetch(...args), }) => {
    const state = {
        entries: new Map(),
        view: emptyView,
        maxActive: checkCap(maxActive),
        count: 0,
        pending: false,
        emptied: Promise.resolve(),
    }, listeners = new Set(), nextNumber = () => (state.count += 1), get = (id) => state.entries.get(id), change = (id, fields) => void (state.entries = patch(state.entries, id, fields)), emit = (event) => {
        state.entries = transition(state.entries, event);
        state.view = reduceView(state.view, event);
        [onEvents[event.type], onEvents.any, ...listeners].forEach((listener) => tell(listener, event));
    }, pause = (id, retryAt = null) => {
        const { abortController, bytesLoaded = 0, status } = get(id) ?? {};
        if (status !== "active")
            return;
        emit({ type: "paused", id, bytesLoaded, retryAt });
        abortController?.abort();
    }, report = (id, { size, revision, etag }, { force = false } = {}) => {
        const { bytesLoaded = 0, reportedAt = 0 } = get(id) ?? {}, now = Date.now();
        if (!force && now - reportedAt < progressEvery)
            return;
        change(id, { reportedAt: now });
        emit({ type: "progress", id, bytesLoaded, size, revision, etag });
    }, finish = (id, { contentType, size }) => {
        const { chunks = [], result } = get(id) ?? {}, blob = new Blob(chunks, { type: contentType });
        // A full or blocked store only means the file is downloaded again next time
        change(id, { saved: store.put(id, blob).catch(() => undefined) });
        emit({ type: "done", id, size, stored: false });
        result?.resolve(blob);
    }, fail = (id, error) => {
        const { result } = get(id) ?? {};
        emit({ type: "failed", id, error: errorData(error) });
        result?.reject(error);
    }, stumble = (id, error) => {
        const { attempts = 0 } = get(id) ?? {}, wait = Math.ceil(retryDelay(attempts, { base: retryBase }));
        if (!retryable(error) || attempts >= maxRetries)
            return fail(id, error);
        change(id, { attempts: attempts + 1 });
        pause(id, Date.now() + wait);
        setTimeout(schedule, wait + 1);
    }, 
    /** One run of one download. Everything it reports is dropped once another run took over */
    start = async (id) => {
        const entry = get(id), { assetId, variant, bytesLoaded, status } = entry, run = nextNumber(), abortController = new AbortController(), latest = {}, isCurrent = () => get(id)?.run === run && get(id)?.status === "active", whenCurrent = (act) => (...args) => isCurrent() ? act(...args) : undefined, addChunk = (chunk) => {
            const { chunks, bytesLoaded: before } = get(id);
            chunks.push(chunk);
            change(id, { bytesLoaded: before + chunk.byteLength, attempts: 0 });
            report(id, latest.grant);
        };
        change(id, { run, abortController });
        emit(status === "queued" ? { type: "started", id } : { type: "resumed", id, bytesLoaded });
        // An event handler may have cancelled or paused it
        if (!isCurrent())
            return;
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
                onAccept: whenCurrent((grant) => {
                    latest.grant = grant;
                    report(id, grant, { force: true });
                }),
                onChunk: whenCurrent(addChunk),
            });
            whenCurrent(() => report(id, latest.grant, { force: true }))();
            whenCurrent(() => finish(id, latest.grant))();
        }
        catch (error) {
            whenCurrent(() => stumble(id, error))();
        }
        schedule();
    }, startWaiting = (id) => {
        const { status } = get(id) ?? {};
        if (status === "queued" || status === "paused")
            void start(id);
    }, runSchedule = () => {
        const { entries, maxActive: cap } = state, ids = plan(entries, { maxActive: cap, now: Date.now() });
        state.pending = false;
        ids.pause.forEach((id) => pause(id));
        ids.start.forEach(startWaiting);
    }, 
    /** Waits for the current code to finish, so requests made together are ranked together */
    schedule = () => {
        if (state.pending)
            return;
        state.pending = true;
        queueMicrotask(runSchedule);
    }, 
    /** A copy from an earlier visit is used without asking the server */
    lookUp = async (id, order) => {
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
export { assetKey, createAssetStream };
