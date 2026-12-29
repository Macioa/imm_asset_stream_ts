/** An HTTP server that grants and streams files, and can hold, cut, refuse, expire or replace them */
import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

type File = { bytes: Buffer; revision: string; etag: string };
type Answer = {
  status: number;
  headers?: Record<string, string>;
  /** Ignores the range and sends the whole file */
  whole?: boolean;
  /** Closes the connection after this many bytes */
  cutAfter?: number;
};
type Call = {
  kind: "grant" | "stream" | "edge";
  id: string;
  revision?: string;
  range?: string;
  authorization?: string;
  cookie?: string;
  sent: number;
};

const STEP = 100;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*, authorization",
  "access-control-expose-headers": "ETag, Content-Range, Content-Length",
};

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const blobSha = async (blob: Blob) => sha(new Uint8Array(await blob.arrayBuffer()));

const readJson = async (request: IncomingMessage) => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return JSON.parse(Buffer.concat(parts).toString() || "{}");
};

const startServer = async ({ via = "server", resumable = true } = {}) => {
  const files = new Map<string, File>();
  const old = new Map<string, File>();
  const calls: Call[] = [];
  const holds = new Map<string, { at: number; open: () => void; opened: Promise<void> }>();
  const answers = new Map<string, Answer[]>();
  const grantAnswers = new Map<string, number[]>();
  const tokens = new Set<string>();
  const state = { count: 0, base: "", streaming: 0, mostStreaming: 0 };

  const put = (id: string, bytes: Buffer = randomBytes(1000)) => {
    const before = files.get(id);
    state.count += 1;
    const revision = `r${state.count}`;
    if (before) old.set(`${id}/${before.revision}`, before);
    files.set(id, { bytes, revision, etag: `"${revision}"` });
    return sha(bytes);
  };

  /** Stops a file's stream at a byte until `release` */
  const hold = (id: string, at = 0) => {
    const parts = { at, open: () => {}, opened: Promise.resolve() };
    parts.opened = new Promise<void>((resolve) => (parts.open = resolve));
    holds.set(id, parts);
  };

  const release = (id: string) => {
    holds.get(id)?.open();
    holds.delete(id);
  };

  const findFile = (id: string, revision?: string) => {
    const file = files.get(id);
    return !revision || file?.revision === revision ? file : old.get(`${id}/${revision}`);
  };

  const signedUrl = (token: string) => `${state.base}/stream?token=${encodeURIComponent(token)}`;

  const grant = async (request: IncomingMessage, response: ServerResponse) => {
    const { asset_id: id, revision } = await readJson(request);
    const status = grantAnswers.get(id)?.shift();
    const file = findFile(id, revision);
    calls.push({ kind: "grant", id, revision, sent: 0 });
    if (status || !file) {
      response.writeHead(status ?? (files.has(id) ? 409 : 404), CORS).end("{}");
      return;
    }
    state.count += 1;
    const token = `${id}~${file.revision}~${state.count}`;
    tokens.add(token);
    response.writeHead(200, { ...CORS, "content-type": "application/json" }).end(
      JSON.stringify({
        asset_id: id,
        variant: "original",
        revision: file.revision,
        etag: file.etag,
        size: file.bytes.length,
        content_type: "text/plain",
        resumable,
        via,
        url: via === "s3" ? signedUrl(token) : `${state.base}/stream`,
        token,
        expires_at: new Date().toISOString(),
      }),
    );
  };

  const send = async (
    response: ServerResponse,
    call: Call,
    file: File,
    start: number,
    cut = Infinity,
  ) => {
    for (let at = start; at < file.bytes.length; at += STEP) {
      const gate = holds.get(call.id);
      if (gate && at >= gate.at) await gate.opened;
      if (response.destroyed) return;
      if (at >= cut) return void response.destroy();
      const part = file.bytes.subarray(at, at + STEP);
      call.sent += part.length;
      response.write(part);
      await new Promise(setImmediate);
    }
    response.end();
  };

  const stream = async (request: IncomingMessage, response: ServerResponse, url: URL) => {
    const { range, authorization, cookie, "if-match": ifMatch } = request.headers;
    const token = authorization?.replace("Bearer ", "") ?? url.searchParams.get("token") ?? "";
    const [id = "", revision] = token.split("~");
    const call: Call = { kind: "stream", id, revision, range, authorization, cookie, sent: 0 };
    const answer = answers.get(id)?.shift();
    const file = findFile(id, revision);
    const refuse = (status: number, headers = {}) =>
      void response.writeHead(status, { ...CORS, ...headers }).end();

    calls.push(call);
    if (!tokens.has(token) || !file) return refuse(403);
    if (answer && answer.status >= 300) return refuse(answer.status, answer.headers);
    if (ifMatch && ifMatch !== file.etag) return refuse(412);

    const size = file.bytes.length;
    const ranged = range && !answer?.whole;
    const start = ranged ? Number(/bytes=(\d+)-/.exec(range)?.[1]) : 0;
    if (ranged && start >= size) return refuse(416, { "content-range": `bytes */${size}` });

    response.writeHead(ranged ? 206 : 200, {
      ...CORS,
      etag: file.etag,
      "content-length": size - start,
      ...(ranged && { "content-range": `bytes ${start}-${size - 1}/${size}` }),
      ...answer?.headers,
    });
    response.flushHeaders();
    state.streaming += 1;
    state.mostStreaming = Math.max(state.mostStreaming, state.streaming);
    response.once("close", () => (state.streaming -= 1));
    await send(response, call, file, start, answer?.cutAfter);
  };

  /** Answers like an edge that returns the signed URL */
  const edge = (request: IncomingMessage, response: ServerResponse) => {
    const { authorization } = request.headers;
    const token = authorization?.replace("Bearer ", "") ?? "";
    calls.push({ kind: "edge", id: token.split("~")[0] ?? "", authorization, sent: 0 });
    if (!tokens.has(token)) return void response.writeHead(403, CORS).end();
    response
      .writeHead(200, { ...CORS, "content-type": "application/json" })
      .end(JSON.stringify({ url: signedUrl(token) }));
  };

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "OPTIONS") return void response.writeHead(204, CORS).end();
    if (url.pathname === "/grants") return void grant(request, response);
    if (url.pathname === "/edge") return edge(request, response);
    return void stream(request, response, url);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  state.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    calls,
    state,
    put,
    hold,
    release,
    url: state.base,
    /** What the next streams of a file answer */
    answer: (id: string, ...next: Answer[]) => answers.set(id, next),
    /** The statuses the next grants of a file answer */
    answerGrant: (id: string, ...next: number[]) => grantAnswers.set(id, next),
    expireTokens: () => tokens.clear(),
    forgetOld: () => old.clear(),
    of: (id: string, kind: Call["kind"]) =>
      calls.filter((call) => call.id === id && call.kind === kind),
    close: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
};

export { blobSha, sha, startServer };
