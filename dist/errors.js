const MESSAGES = {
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
const assetError = (code, { status = null, message = MESSAGES[code] } = {}) => Object.assign(new Error(message), { code, status });
const isAssetError = (error) => error instanceof Error && "code" in error && String(error.code) in MESSAGES;
/** Anything thrown that is not already an asset error came from fetch, so it is a lost connection */
const toAssetError = (error) => isAssetError(error) ? error : assetError("network", { message: String(error) });
const errorData = ({ code, message, status }) => ({
    code,
    message,
    status,
});
export { assetError, errorData, isAssetError, toAssetError };
