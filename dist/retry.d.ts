declare const retryDelay: (attempt: number, { base, random }?: {
    base?: number | undefined;
    random?: number | undefined;
}) => number;
export { retryDelay };
