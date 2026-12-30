import type { SharedState } from "./state.ts";
import type { AssetStore, AssetStream } from "./types.ts";
/** The id of an asset's variant in events, the view and the control functions */
declare const assetKey: (assetId: string, variant?: string) => string;
declare const createControls: ({ state, listeners, get, change, emit, nextNumber }: SharedState, { store, schedule }: {
    store: AssetStore;
    schedule: () => void;
}) => AssetStream;
export { assetKey, createControls };
