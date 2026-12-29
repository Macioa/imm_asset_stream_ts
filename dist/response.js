const RETRY = [408, 425, 429];
/** A range that can't be read is not trusted, since the bytes might belong anywhere */
const continues = ({ contentRange, offset, size }) => {
    const [_all, start, total] = /^bytes (\d+)-\d+\/(\d+)$/.exec(contentRange ?? "") ?? [];
    return Number(start) === offset && Number(total) === size;
};
const isRetryable = (status) => status >= 500 || RETRY.includes(status);
const readAnswer = (answer) => {
    const { status, offset, size } = answer;
    switch (status) {
        case 200:
            return offset === 0 ? "append" : "from_start";
        case 206:
            return continues(answer) ? "append" : "restart";
        case 401:
        case 403:
            return "sign_in_again";
        case 409:
        case 412:
            return "restart";
        case 416:
            return offset === size ? "complete" : "restart";
        default:
            return isRetryable(status) ? "retry" : "fail";
    }
};
export { isRetryable, readAnswer };
