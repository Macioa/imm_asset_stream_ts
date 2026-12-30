import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { readAnswer } from "../src/response.ts";
import { retryDelay } from "../src/retry.ts";
import { blobSha } from "./support/asset_server.ts";
import { setup } from "./support/setup.ts";

/** Starts "low", then pauses it at a byte by asking for "high" */
const paused = async (options: Parameters<typeof setup>[0] = {}, at = 500) => {
  const all = await setup({ maxActive: 1, ...options });
  const { server, assets, until, inStatus } = all;
  const sha = server.put("low");
  server.put("high");
  server.hold("low", at);
  server.hold("high");
  const low = assets.request("low");
  await until(() => expect(assets.getView().low?.bytesLoaded).toBe(at));
  const high = assets.request("high", { priority: 1 });
  await until(() => expect([inStatus("active"), inStatus("paused")]).toEqual(["high", "low"]));
  const resume = () => {
    server.release("low");
    server.release("high");
  };
  return { ...all, sha, low, high, resume };
};

describe("pause and resume", () => {
  it("P1-P3, P5 pauses the lower one, then continues it from the same byte with a new grant", async () => {
    const { server, assets, sha, low, resume } = await paused();
    expect(assets.getView().low).toMatchObject({
      status: "paused",
      bytesLoaded: 500,
      progress: 0.5,
    });
    resume();
    expect(await blobSha(await low)).toBe(sha);

    const streams = server.of("low", "stream");
    expect(streams.map(({ range }) => range)).toEqual([undefined, "bytes=500-"]);
    expect(streams.reduce((total, { sent }) => total + sent, 0)).toBe(1000);
    expect(server.of("low", "grant").map(({ revision }) => revision)).toEqual([
      undefined,
      streams[0]?.revision,
    ]);
    expect(server.calls.filter(({ id }) => id === "low").map(({ kind }) => kind)).toEqual([
      "grant",
      "stream",
      "grant",
      "stream",
    ]);
  });

  it("P4 keeps a file intact through 10 pauses at random points", async () => {
    const { server, assets, until } = await setup({ maxActive: 1 });
    const sha = server.put("low", randomBytes(20_000));
    const steps = Array.from({ length: 198 }, (_, n) => 100 * (n + 1));
    const points = steps
      .sort(() => Math.random() - 0.5)
      .slice(0, 10)
      .sort((x, y) => x - y);
    server.hold("low", points[0]);
    const low = assets.request("low");

    for (const [n, point] of points.entries()) {
      server.put(`high${n}`);
      server.hold(`high${n}`);
      await until(() => expect(assets.getView().low?.bytesLoaded).toBe(point));
      const high = assets.request(`high${n}`, { priority: 1 });
      await until(() => expect(assets.getView().low?.status).toBe("paused"));
      server.release("low");
      if (points[n + 1]) server.hold("low", points[n + 1]);
      server.release(`high${n}`);
      await high;
    }
    expect(await blobSha(await low)).toBe(sha);
    expect(server.of("low", "stream")).toHaveLength(11);
  });

  it("P6 never sends an expired token again", async () => {
    const { server, sha, low, resume } = await paused();
    server.expireTokens();
    server.answer("high", { status: 200 });
    resume();
    expect(await blobSha(await low)).toBe(sha);
    const tokens = server.of("low", "stream").map(({ authorization }) => authorization);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it("P7 fails when access was removed, and frees the slot", async () => {
    const { server, assets, low, resume } = await paused();
    server.put("next");
    const next = assets.request("next");
    server.answerGrant("low", 404);
    resume();
    await expect(low).rejects.toMatchObject({ code: "not_found", status: 404 });
    await next;
    expect(assets.getView().low).toMatchObject({ status: "failed", error: { code: "not_found" } });
  });

  it("P8 finishes the pinned revision after the file was replaced", async () => {
    const { server, sha, low, resume } = await paused();
    server.put("low");
    resume();
    expect(await blobSha(await low)).toBe(sha);
  });

  it("P8 restarts on the new file when the pinned revision is gone", async () => {
    const { server, low, resume, typesOf } = await paused();
    const newSha = server.put("low");
    server.forgetOld();
    resume();
    expect(await blobSha(await low)).toBe(newSha);
    expect(typesOf("low")).toContain("restarted");
  });

  it("P10 ignores bytes from a run that was stopped", async () => {
    const late: ReadableStreamDefaultController<Uint8Array>[] = [];
    const { server, assets, until } = await setup({
      maxActive: 1,
      // Ignores the abort signal, as a slow network layer might
      fetch: async (url, init) => {
        if (
          !String(url).includes("low") &&
          !new Headers(init?.headers).get("authorization")?.includes("low")
        )
          return fetch(url, init);
        const ranged = new Headers(init?.headers).get("range");
        const body = new ReadableStream<Uint8Array>({
          start: (controller) => void late.push(controller),
        });
        return new Response(
          body,
          ranged ? { status: 206, headers: { "content-range": "bytes 2-5/6" } } : {},
        );
      },
    });
    server.put("low", Buffer.from("abcdef"));
    server.put("high");
    const low = assets.request("low");
    await until(() => expect(late).toHaveLength(1));
    late[0]?.enqueue(Buffer.from("ab"));
    await until(() => expect(assets.getView().low?.bytesLoaded).toBe(2));
    await assets.request("high", { priority: 1 });
    await until(() => expect(late).toHaveLength(2));
    try {
      late[0]?.enqueue(Buffer.from("XXXX"));
    } catch {
      // Already closed by the abort, which is as good
    }
    late[1]?.enqueue(Buffer.from("cdef"));
    late[1]?.close();
    expect(await (await low).text()).toBe("abcdef");
  });

  it("P11 starts a file that can't be resumed from zero", async () => {
    const { server, sha, low, resume } = await paused({ server: { resumable: false } });
    resume();
    expect(await blobSha(await low)).toBe(sha);
    expect(server.of("low", "stream").map(({ range }) => range)).toEqual([undefined, undefined]);
  });

  it("P12 warns when the browser can't read Content-Range, and still gets the whole file", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    // As a browser hides it when the CORS rules don't expose it
    const hiding: typeof fetch = async (url, init) => {
      const response = await fetch(url, init);
      const { body, status } = response;
      if (status !== 206) return response;
      return Object.defineProperty(new Response(body, { status }), "url", { value: response.url });
    };
    const { server, sha, low, resume } = await paused({ fetch: hiding });
    resume();
    expect(await blobSha(await low)).toBe(sha);
    expect(server.of("low", "stream").map(({ range }) => range)).toEqual([
      undefined,
      "bytes=500-",
      undefined,
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(
      /"low" can't resume.*Content-Range from http:\/\/[\w.]+:\d+\. Add "Content-Range" to ExposeHeaders/,
    );
    warn.mockRestore();
  });

  it("P13 doesn't warn about an ordinary resume", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { low, resume } = await paused();
    resume();
    await low;
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("answers", () => {
  const at = (status: number, contentRange: string | null = null, offset = 5) =>
    readAnswer({ status, contentRange, offset, size: 10 });

  it("P9 reads every row of the plan's table", () => {
    expect(at(206, "bytes 5-9/10")).toBe("append");
    expect(at(206, "bytes 0-9/10")).toBe("restart");
    expect(at(206, "bytes 5-9/11")).toBe("restart");
    expect(at(206, null)).toBe("restart");
    expect(at(200)).toBe("from_start");
    expect(at(200, null, 0)).toBe("append");
    expect([at(412), at(409)]).toEqual(["restart", "restart"]);
    expect([at(416), at(416, null, 10)]).toEqual(["restart", "complete"]);
    expect([at(401), at(403)]).toEqual(["sign_in_again", "sign_in_again"]);
    expect([429, 500, 503].map((status) => at(status))).toEqual(["retry", "retry", "retry"]);
    expect(at(404)).toBe("fail");
  });

  it.each([
    ["the server ignores the range", { status: 200, whole: true }],
    [
      "the range starts elsewhere",
      { status: 200, headers: { "content-range": "bytes 1-999/1000" } },
    ],
    ["the file changed", { status: 412 }],
    ["the range is refused", { status: 416 }],
    ["the token is refused once", { status: 401 }],
    ["the server is busy", { status: 503 }],
  ])("P9 still delivers the right file when %s", async (_name, answer) => {
    const { server, sha, low, resume } = await paused();
    server.answer("low", answer);
    resume();
    expect(await blobSha(await low)).toBe(sha);
  });

  it("P9 gives up when a new grant is refused too", async () => {
    const { server, assets } = await setup();
    server.put("a");
    server.answer("a", { status: 403 }, { status: 403 });
    await expect(assets.request("a")).rejects.toMatchObject({ code: "forbidden" });
    expect(server.of("a", "grant")).toHaveLength(2);
  });

  it("P9 does not restart forever", async () => {
    const { server, assets } = await setup();
    server.put("a");
    server.answer("a", ...Array.from({ length: 9 }, () => ({ status: 412 })));
    await expect(assets.request("a")).rejects.toMatchObject({ code: "size_mismatch" });
    expect(server.of("a", "stream")).toHaveLength(3);
  });

  it("P12 continues after a lost connection, and others run meanwhile", async () => {
    const { server, assets, events } = await setup({ maxActive: 1, retryBase: 100 });
    const sha = server.put("cut");
    server.put("other");
    server.answer("cut", { status: 200, cutAfter: 400 });
    const cut = assets.request("cut");
    const other = assets.request("other");
    expect(await blobSha(await cut)).toBe(sha);
    await other;
    const order = events.flatMap((event) => (event.type === "done" ? [event.id] : []));
    expect(order).toEqual(["other", "cut"]);
    expect(server.of("cut", "stream")[1]?.range).toMatch(/^bytes=[1-9]\d*-$/);
  });

  it("P12 waits longer each time, then fails", async () => {
    expect([0, 1, 2, 20].map((attempt) => retryDelay(attempt, { base: 500, random: 1 }))).toEqual([
      500, 1000, 2000, 30_000,
    ]);
    const { server, assets } = await setup({ maxRetries: 3 });
    server.put("a");
    server.answer("a", ...Array.from({ length: 9 }, () => ({ status: 503 })));
    await expect(assets.request("a")).rejects.toMatchObject({ code: "http", status: 503 });
    expect(server.of("a", "stream")).toHaveLength(4);
  });
});
