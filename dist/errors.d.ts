/**
 * Builds the errors a download can end with, and turns them into plain data for events.
 *
 * @module src/errors
 * @example
 * ```ts
 * import { assetError, errorData } from "./errors.ts";
 * errorData(assetError("not_found", { status: 404 })); // { code: "not_found", message: ..., status: 404 }
 * ```
 */
import type { AssetError, AssetErrorCode, AssetErrorData } from "./types.ts";
declare const assetError: (code: AssetErrorCode, { status, message }?: {
    status?: number | null;
    message?: string;
}) => AssetError;
declare const isAssetError: (error: unknown) => error is AssetError;
/** Anything thrown that is not already an asset error came from fetch, so it is a lost connection */
declare const toAssetError: (error: unknown) => AssetError;
declare const errorData: ({ code, message, status }: AssetErrorData) => AssetErrorData;
export { assetError, errorData, isAssetError, toAssetError };
