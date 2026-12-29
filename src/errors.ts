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

const MESSAGES: Record<AssetErrorCode, string> = {
  cancelled: "The download was cancelled",
  forbidden: "The download was refused",
  http: "The server answered with an error",
  invalid_grant: "The grant is missing a field",
  invalid_option: "The option is not valid",
  invalid_priority: "A priority must be a finite number",
  network: "The connection failed",
  not_found: "The asset is missing or not allowed",
  revision_gone: "This revision of the asset no longer exists",
  size_mismatch: "The file is not the size the server promised",
  unauthenticated: "Not signed in",
};

const assetError = (
  code: AssetErrorCode,
  { status = null, message = MESSAGES[code] }: { status?: number | null; message?: string } = {},
): AssetError => Object.assign(new Error(message), { code, status });

const isAssetError = (error: unknown): error is AssetError =>
  error instanceof Error && "code" in error && String(error.code) in MESSAGES;

/** Anything thrown that is not already an asset error came from fetch, so it is a lost connection */
const toAssetError = (error: unknown): AssetError =>
  isAssetError(error) ? error : assetError("network", { message: String(error) });

const errorData = ({ code, message, status }: AssetErrorData): AssetErrorData => ({
  code,
  message,
  status,
});

export { assetError, errorData, isAssetError, toAssetError };
