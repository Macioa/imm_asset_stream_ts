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
import { download, retryable } from "./download.js";
import { errorData } from "./errors.js";
import { retryDelay } from "./retry.js";
const createRun = ({ get, change, emit, nextNumber }, { requestGrant, edge, store, maxRetries, retryBase, progressEvery, fetch: send }) => {
    const pause = (id, retryAt = null) => {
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
    }, addChunk = (id, grant, chunk) => {
        const { chunks, bytesLoaded } = get(id);
        chunks.push(chunk);
        change(id, { bytesLoaded: bytesLoaded + chunk.byteLength, attempts: 0 });
        report(id, grant);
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
    }, retryOrFail = (id, error, schedule) => {
        const { attempts = 0 } = get(id) ?? {}, wait = Math.ceil(retryDelay(attempts, { base: retryBase }));
        if (!retryable(error) || attempts >= maxRetries)
            return fail(id, error);
        change(id, { attempts: attempts + 1 });
        pause(id, Date.now() + wait);
        setTimeout(schedule, wait + 1);
    }, 
    /** Everything a run reports is dropped once another run took over */
    start = async (id, schedule) => {
        const entry = get(id), { assetId, variant, bytesLoaded, status } = entry, run = nextNumber(), abortController = new AbortController(), latest = {}, isCurrent = () => get(id)?.run === run && get(id)?.status === "active", whenCurrent = (act) => (...args) => isCurrent() ? act(...args) : undefined;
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
                onChunk: whenCurrent((chunk) => addChunk(id, latest.grant, chunk)),
            });
            whenCurrent(() => report(id, latest.grant, { force: true }))();
            whenCurrent(() => finish(id, latest.grant))();
        }
        catch (error) {
            whenCurrent(() => retryOrFail(id, error, schedule))();
        }
        schedule();
    };
    return { start, pause };
};
export { createRun };
