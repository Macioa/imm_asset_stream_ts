import type { AssetEvent, AssetView, Entries, Listener, OnEvents, StreamEntry } from "./types.ts";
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
declare const checkCap: (maxActive: number) => number;
declare const createState: ({ maxActive, onEvents, }: {
    maxActive: number;
    onEvents: OnEvents;
}) => SharedState;
export { checkCap, createState };
export type { SharedState };
