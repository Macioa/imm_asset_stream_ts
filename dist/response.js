const RETRY = [408, 425, 429];
/** A range that can't be read is not trusted, since the bytes might belong anywhere */
const continues = ({ contentRange, offset, size }) => {
    const [_all, start, total] = /^bytes (\d+)-\d+\/(\d+)$/.exec(contentRange ?? "") ?? [];
    return Number(start) === offset && Number(total) === size;
};
/** The rest was sent, but the browser may not read where it starts: a CORS rule is missing */
const hidesRange = ({ status, contentRange }) => status === 206 && contentRange === null;
/** The address no longer accepts this grant. A new one may still be accepted */
const isRefusal = (status) => status === 401 || status === 403;
const isRetryable = (status) => status >= 500 || RETRY.includes(status);
const readAnswer = (answer) => {
    const { status, offset, size } = answer;
    switch (status) {
        case 200:
            return offset === 0 ? "append" : "from_start";
        case 206:
            return continues(answer) ? "append" : "restart";
        case 409:
        case 412:
            return "restart";
        case 416:
            return offset === size ? "complete" : "restart";
        default:
            if (isRefusal(status))
                return "sign_in_again";
            return isRetryable(status) ? "retry" : "fail";
    }
};
export { hidesRange, isRefusal, isRetryable, readAnswer };
