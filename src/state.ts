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
import { assetError } from "./errors.ts";
import { patch, transition } from "./transition.ts";
import type { AssetEvent, AssetView, Entries, Listener, OnEvents, StreamEntry } from "./types.ts";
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

type SharedState = {
  state: State;
  listeners: Set<Listener>;
  nextNumber: () => number;
  get: (id: string) => StreamEntry | undefined;
  change: (id: string, fields: Partial<StreamEntry>) => void;
  /** Applies the event to the state, then tells the listeners */
  emit: (event: AssetEvent) => void;
};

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

const createState = ({
  maxActive,
  onEvents,
}: {
  maxActive: number;
  onEvents: OnEvents;
}): SharedState => {
  const state: State = {
      entries: new Map(),
      view: emptyView,
      maxActive: checkCap(maxActive),
      count: 0,
      pending: false,
      emptied: Promise.resolve(),
    },
    listeners = new Set<Listener>();

  return {
    state,
    listeners,
    nextNumber: () => (state.count += 1),
    get: (id) => state.entries.get(id),
    change: (id, fields) => void (state.entries = patch(state.entries, id, fields)),
    emit: (event) => {
      state.entries = transition(state.entries, event);
      state.view = reduceView(state.view, event);
      [onEvents[event.type] as Listener | undefined, onEvents.any, ...listeners].forEach(
        (listener) => tell(listener, event),
      );
    },
  };
};

export { checkCap, createState };
export type { SharedState };
