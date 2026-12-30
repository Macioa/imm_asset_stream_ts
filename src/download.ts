/**
 * Runs one download: asks for a grant, opens the stream where it left off and passes the bytes on.
 * It throws when the download can't go on now, and `retryable` tells whether trying later may help.
 *
 * @module src/download
 * @example
 * ```ts
 * import { download } from "./download.ts";
 * await download({ assetId: "report-42", position, onAccept, onChunk, onRestart, signal, requestGrant, fetch });
 * ```
 */
import { streamRequest, urlRequest } from "./edge.ts";
import { assetError, isAssetError, toAssetError } from "./errors.ts";
import { hidesRange, isRefusal, isRetryable, readAnswer } from "./response.ts";
import type { Action } from "./response.ts";
import type { AssetError, Chunk, EdgeOptions, Grant, RequestGrant, StreamEntry } from "./types.ts";

type Position = Pick<StreamEntry, "bytesLoaded" | "revision" | "etag">;

type Download = {
  assetId: string;
  variant?: string;
  requestGrant: RequestGrant;
  fetch: typeof fetch;
  edge?: EdgeOptions;
  signal: AbortSignal;
  /** Where the download stands now */
  position: () => Position;
  onAccept: (grant: Grant) => void;
  onChunk: (chunk: Chunk) => void;
  /** The bytes so far belong to another file and must go */
  onRestart: () => void;
};

/** What may still be tried within one run, so a confused server can't cause an endless loop */
type Budget = { signIns: number; restarts: number };

const BUDGET: Budget = { signIns: 1, restarts: 2 };

const READS_BODY: Action[] = ["append", "from_start"];

const retryable = ({ code, status }: AssetError) =>
  code === "network" || (code === "http" && isRetryable(status ?? 0));

const refused = (status: number) =>
  assetError(isRefusal(status) ? "forbidden" : "http", { status });

const isSameFile = ({ revision, etag }: Position, grant: Grant) =>
  grant.resumable && grant.revision === revision && grant.etag === etag;

/** The body is not needed, so the connection is freed */
const discard = async ({ body }: Response) => body?.cancel().catch(() => undefined);

const restart = (job: Download, budget: Budget) => {
  if (budget.restarts === 0) throw assetError("size_mismatch");
  job.onRestart();
  return run(job, { ...budget, restarts: budget.restarts - 1 });
};

const warnHiddenRange = (assetId: string, { url }: Response) =>
  console.warn(
    `imm_asset_stream: "${assetId}" can't resume and starts over, because the browser can't read ` +
      `Content-Range from ${URL.canParse(url) ? new URL(url).origin : "its server"}. Add ` +
      `"Content-Range" to ExposeHeaders in its CORS rules.`,
  );

const signInAgain = (job: Download, budget: Budget, status: number) => {
  if (budget.signIns === 0) throw refused(status);
  return run(job, { ...budget, signIns: budget.signIns - 1 });
};

/** Resuming names the revision. If that one is gone, the current one is fetched from the start */
const getGrant = async (job: Download): Promise<Grant> => {
  const { assetId, variant, requestGrant, position, onRestart, signal } = job,
    { revision } = position();

  try {
    return await requestGrant({ assetId, variant, revision, signal });
  } catch (error) {
    if (!revision || !isAssetError(error) || error.code !== "revision_gone") throw error;
    onRestart();
    return requestGrant({ assetId, variant, signal });
  }
};

const readBody = async ({ body }: Response, { onChunk, signal }: Download) =>
  body?.pipeTo(new WritableStream<Chunk>({ write: onChunk }), { signal });

/** Fewer bytes than promised means the connection was cut. More means it is another file */
const checkSize = ({ position }: Download, { size }: Grant) => {
  const { bytesLoaded } = position();
  if (bytesLoaded < size) throw assetError("network");
  if (bytesLoaded > size) throw assetError("size_mismatch");
};

const askForUrl = async ({ edge, fetch: send, signal }: Download, grant: Grant) => {
  const ask = urlRequest(grant, edge),
    response = ask && (await send(ask.url, { ...ask.init, signal }));

  if (!response) return {};
  if (response.ok) return { signedUrl: ((await response.json()) as { url: string }).url };
  await discard(response);
  return { status: response.status };
};

const accept = async (job: Download, grant: Grant, response: Response) => {
  job.onAccept(grant);
  await readBody(response, job);
  checkSize(job, grant);
};

const receive = async (job: Download, grant: Grant, response: Response, budget: Budget) => {
  const { status, headers } = response,
    contentRange = headers.get("content-range"),
    action = readAnswer({
      status,
      contentRange,
      offset: job.position().bytesLoaded,
      size: grant.size,
    });

  if (hidesRange({ status, contentRange })) warnHiddenRange(job.assetId, response);
  if (!READS_BODY.includes(action)) await discard(response);

  switch (action) {
    case "append":
      return accept(job, grant, response);
    case "from_start":
      job.onRestart();
      return accept(job, grant, response);
    case "complete":
      return job.onAccept(grant);
    case "restart":
      return restart(job, budget);
    case "sign_in_again":
      return signInAgain(job, budget, status);
    default:
      throw refused(status);
  }
};

const stream = async (job: Download, grant: Grant, signedUrl: string | undefined) => {
  const { edge, position, fetch: send, signal } = job,
    { url, init } = streamRequest(grant, { offset: position().bytesLoaded, edge, signedUrl });
  return send(url, { ...init, signal });
};

const run = async (job: Download, budget: Budget): Promise<void> => {
  const grant = await getGrant(job),
    { signedUrl, status = 200 } = await askForUrl(job, grant);

  if (isRefusal(status)) return signInAgain(job, budget, status);
  if (status !== 200) throw refused(status);
  if (job.position().bytesLoaded > 0 && !isSameFile(job.position(), grant)) job.onRestart();
  return receive(job, grant, await stream(job, grant, signedUrl), budget);
};

const download = (job: Download) =>
  run(job, BUDGET).catch((error: unknown) => {
    throw toAssetError(error);
  });

export { download, retryable };
