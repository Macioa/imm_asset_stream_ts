/**
 * Says what an HTTP answer means for a download: keep the bytes, start over, sign in again, wait or
 * give up.
 *
 * @module src/response
 * @example
 * ```ts
 * import { readAnswer } from "./response.ts";
 * readAnswer({ status: 206, contentRange: "bytes 5-9/10", offset: 5, size: 10 }); // "append"
 * ```
 */
type Answer = {
    status: number;
    contentRange: string | null;
    offset: number;
    size: number;
};
type Action = "append" | "from_start" | "restart" | "complete" | "sign_in_again" | "retry" | "fail";
/** The rest was sent, but the browser may not read where it starts: a CORS rule is missing */
declare const hidesRange: ({ status, contentRange }: Pick<Answer, "status" | "contentRange">) => boolean;
/** The address no longer accepts this grant. A new one may still be accepted */
declare const isRefusal: (status: number) => status is 401 | 403;
declare const isRetryable: (status: number) => boolean;
declare const readAnswer: (answer: Answer) => Action;
export { hidesRange, isRefusal, isRetryable, readAnswer };
export type { Action };
