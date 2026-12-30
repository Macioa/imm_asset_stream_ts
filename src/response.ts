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
type Answer = { status: number; contentRange: string | null; offset: number; size: number };

type Action = "append" | "from_start" | "restart" | "complete" | "sign_in_again" | "retry" | "fail";

const RETRY = [408, 425, 429];

/** A range that can't be read is not trusted, since the bytes might belong anywhere */
const continues = ({ contentRange, offset, size }: Answer) => {
  const [_all, start, total] = /^bytes (\d+)-\d+\/(\d+)$/.exec(contentRange ?? "") ?? [];
  return Number(start) === offset && Number(total) === size;
};

/** The rest was sent, but the browser may not read where it starts: a CORS rule is missing */
const hidesRange = ({ status, contentRange }: Pick<Answer, "status" | "contentRange">) =>
  status === 206 && contentRange === null;

/** The address no longer accepts this grant. A new one may still be accepted */
const isRefusal = (status: number) => status === 401 || status === 403;

const isRetryable = (status: number) => status >= 500 || RETRY.includes(status);

const readAnswer = (answer: Answer): Action => {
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
      if (isRefusal(status)) return "sign_in_again";
      return isRetryable(status) ? "retry" : "fail";
  }
};

export { hidesRange, isRefusal, isRetryable, readAnswer };
export type { Action };
