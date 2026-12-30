/**
 * The one state of a download manager, and the only ways to read and change it. The run, the queue and
 * the controls share it.
 *
 * @module src/state
 * @example
 * ```ts
 * import { createState } from "./state.ts";
 * const shared = createState({ maxActive: 10, onEvents: { done: ({ id }) => console.log(id) } });
 * shared.emit({ type: "queued", id: "report-42", priority: null });
 * ```
 */
import { assetError } from "./errors.js";
import { patch, transition } from "./transition.js";
import { emptyView, reduceView } from "./view.js";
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
const createState = ({ maxActive, onEvents, }) => {
    const state = {
        entries: new Map(),
        view: emptyView,
        maxActive: checkCap(maxActive),
        count: 0,
        pending: false,
        emptied: Promise.resolve(),
    }, listeners = new Set();
    return {
        state,
        listeners,
        nextNumber: () => (state.count += 1),
        get: (id) => state.entries.get(id),
        change: (id, fields) => void (state.entries = patch(state.entries, id, fields)),
        emit: (event) => {
            state.entries = transition(state.entries, event);
            state.view = reduceView(state.view, event);
            [onEvents[event.type], onEvents.any, ...listeners].forEach((listener) => tell(listener, event));
        },
    };
};
export { checkCap, createState };
