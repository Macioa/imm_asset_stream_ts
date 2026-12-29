import { readdirSync, readFileSync } from "node:fs";
import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { describe, expect, it, vi } from "vitest";
import {
  createAssetStream,
  emptyView,
  httpGrant,
  memoryStore,
  reduceView,
  type AssetEvent,
} from "../src/index.ts";
import { blobSha } from "./support/asset_server.ts";
import { setup } from "./support/setup.ts";

describe("no repeat downloads", () => {
  it("D1 returns a finished file without the network", async () => {
    const { server, assets } = await setup();
    const sha = server.put("a");
    await assets.request("a");
    const calls = server.calls.length;
    expect(await blobSha(await assets.request("a"))).toBe(sha);
    expect(server.calls).toHaveLength(calls);
  });

  it("D2 shares one download between requests", async () => {
    const { server, assets } = await setup();
    const sha = server.put("a");
    const blobs = await Promise.all(Array.from({ length: 5 }, () => assets.request("a")));
    expect(await Promise.all(blobs.map(blobSha))).toEqual(Array.from({ length: 5 }, () => sha));
    expect(server.of("a", "stream")).toHaveLength(1);
  });

  it("D3 downloads again with force, and keeps the new file", async () => {
    const { server, assets } = await setup();
    server.put("a");
    await assets.request("a");
    const sha = server.put("a");
    expect(await blobSha(await assets.request("a", { force: true }))).toBe(sha);
    expect(await blobSha(await assets.request("a"))).toBe(sha);
    expect([server.of("a", "grant").length, server.of("a", "stream").length]).toEqual([2, 2]);
  });

  it("D4 replaces a running download with force, and earlier callers get the new file", async () => {
    const { server, assets, until } = await setup();
    server.put("a");
    server.hold("a", 300);
    const first = assets.request("a");
    await until(() => expect(assets.getView().a?.bytesLoaded).toBe(300));
    const sha = server.put("a");
    server.release("a");
    const second = assets.request("a", { force: true });
    expect(await Promise.all([first, second].map(async (blob) => blobSha(await blob)))).toEqual([
      sha,
      sha,
    ]);
  });

  it("D5 uses a file kept from an earlier visit, more than once", async () => {
    const store = memoryStore();
    const { server, assets, events } = await setup({ store });
    await store.put("a", new Blob(["kept"]));
    expect(await (await assets.request("a")).text()).toBe("kept");
    expect(await (await assets.request("a")).text()).toBe("kept");
    expect(server.calls).toEqual([]);
    expect(events).toContainEqual({ type: "done", id: "a", size: 4, stored: true });
  });

  it("downloads once more, for everyone, when the store lost the file", async () => {
    const store = memoryStore();
    const { server, assets } = await setup({ store });
    server.put("a");
    await assets.request("a");
    await store.clear();
    await Promise.all([assets.request("a"), assets.request("a"), assets.request("a")]);
    expect(server.of("a", "stream")).toHaveLength(2);
  });

  it("still delivers when the store is full", async () => {
    const store = { ...memoryStore(), put: () => Promise.reject(new Error("full")) };
    const { server, assets } = await setup({ store });
    const sha = server.put("a");
    expect(await blobSha(await assets.request("a"))).toBe(sha);
  });

  it("handles an empty file and variants", async () => {
    const { server, assets } = await setup();
    server.put("empty", Buffer.alloc(0));
    expect((await assets.request("empty")).size).toBe(0);
    await assets.request("empty", { variant: "thumb" });
    expect(Object.keys(assets.getView())).toEqual(["empty", "empty:thumb"]);
  });
});

describe("grants and the edge", () => {
  it("E1, E5 streams from S3 without a token header or cookies", async () => {
    const { server, assets } = await setup({ server: { via: "s3" } });
    server.put("a");
    await assets.request("a");
    expect(server.of("a", "edge")).toEqual([]);
    expect(server.of("a", "stream")[0]).toMatchObject({
      authorization: undefined,
      cookie: undefined,
    });
  });

  it("E2 sends the token to a proxying edge", async () => {
    const { server, assets: _unused } = await setup({ server: { via: "s3" } });
    const assets = createAssetStream({
      requestGrant: httpGrant({ url: `${server.url}/grants` }),
      edge: { url: `${server.url}/stream` },
    });
    const sha = server.put("a");
    expect(await blobSha(await assets.request("a"))).toBe(sha);
    expect(server.of("a", "stream")[0]?.authorization).toMatch(/^Bearer a~/);
  });

  it("E3, E5 asks the edge for the URL, then streams it without the token", async () => {
    const { server } = await setup({ server: { via: "s3" } });
    const assets = createAssetStream({
      requestGrant: httpGrant({ url: `${server.url}/grants` }),
      edge: { url: `${server.url}/edge`, deliver: "url" },
    });
    server.put("a");
    await assets.request("a");
    expect(server.calls.map(({ kind }) => kind)).toEqual(["grant", "edge", "stream"]);
    expect(server.of("a", "stream")[0]?.authorization).toBeUndefined();
  });

  it("E4 tries one new grant when the edge refuses, then fails with nothing kept", async () => {
    const store = memoryStore();
    const { server } = await setup();
    const assets = createAssetStream({
      store,
      requestGrant: async (request) => {
        const grant = await httpGrant({ url: `${server.url}/grants` })(request);
        server.expireTokens();
        return grant;
      },
      edge: { url: `${server.url}/edge`, deliver: "url" },
    });
    server.put("a");
    await expect(assets.request("a")).rejects.toMatchObject({ code: "forbidden", status: 403 });
    expect(server.of("a", "grant")).toHaveLength(2);
    expect(await store.get("a")).toBeUndefined();
  });

  it("completes a relative address with the address of the API", async () => {
    const answer = { revision: "1", etag: "1", token: "t", size: 1, via: "server", url: "/stream" };
    const send = async () =>
      Object.defineProperty(Response.json(answer), "url", { value: "https://api.test/grants" });
    const requestGrant = httpGrant({ url: "https://api.test/grants", fetch: send });
    const { url } = await requestGrant({ assetId: "a", signal: new AbortController().signal });
    expect(url).toBe("https://api.test/stream");
  });

  it("refuses a grant with missing fields", async () => {
    const send = async () => Response.json({ asset_id: "a", url: "http://x" });
    const assets = createAssetStream({ requestGrant: httpGrant({ url: "http://x", fetch: send }) });
    await expect(assets.request("a")).rejects.toMatchObject({ code: "invalid_grant" });
  });
});

describe("state and events", () => {
  it("R3, R4 reports events in order, and they rebuild the view", async () => {
    const { server, assets, events, typesOf, until } = await setup({ maxActive: 1 });
    server.put("low");
    server.put("high");
    server.hold("low", 500);
    const low = assets.request("low");
    await until(() => expect(assets.getView().low?.bytesLoaded).toBe(500));
    const high = assets.request("high", { priority: 1 });
    await high;
    server.release("low");
    await low;
    const steps = typesOf("low").filter((type, n, all) => type !== all[n - 1]);
    expect(steps).toEqual([
      "queued",
      "started",
      "progress",
      "paused",
      "resumed",
      "progress",
      "done",
    ]);
    expect(events.reduce(reduceView, emptyView)).toEqual(assets.getView());
  });

  it("R2 is safe to keep in Redux", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const slice = createSlice({
      name: "assets",
      initialState: emptyView,
      reducers: {
        assetEvent: (view, { payload }: PayloadAction<AssetEvent>) => reduceView(view, payload),
      },
    });
    const store = configureStore({ reducer: { assets: slice.reducer } });
    const { server, assets } = await setup({
      onEvents: { any: (event) => void store.dispatch(slice.actions.assetEvent(event)) },
    });
    server.put("a");
    await assets.request("a");
    await expect(assets.request("missing")).rejects.toThrow();
    expect(store.getState().assets).toEqual(assets.getView());
    expect(JSON.parse(JSON.stringify(store.getState().assets))).toEqual(assets.getView());
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("R5 limits progress events, and always reports the end", async () => {
    const { server, assets, events } = await setup({ progressEvery: 100 });
    server.put("a", Buffer.alloc(300_000));
    const began = Date.now();
    await assets.request("a");
    const progress = events.filter((event) => event.type === "progress");
    expect(progress.length).toBeLessThanOrEqual(3 + (Date.now() - began) / 100);
    expect(progress.at(-1)).toMatchObject({ bytesLoaded: 300_000, size: 300_000 });
  });

  it("R6 returns the same view until something changes", async () => {
    const { server, assets } = await setup();
    server.put("a");
    await assets.request("a");
    const view = assets.getView();
    await assets.request("a");
    expect(assets.getView()).toBe(view);
  });

  it("R7 survives a handler that throws", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const { server, assets } = await setup({
      onEvents: {
        started: () => {
          throw new Error("handler");
        },
      },
    });
    const sha = server.put("a");
    expect(await blobSha(await assets.request("a"))).toBe(sha);
    expect(() => vi.runAllTimers()).toThrow("handler");
    vi.useRealTimers();
  });

  it("R8 cancel and clear stop requests, reject callers and empty the store", async () => {
    const store = memoryStore();
    const { server, assets, until } = await setup({ store });
    ["a", "b", "c"].forEach((id) => server.put(id));
    server.hold("a", 100);
    server.hold("b", 100);
    await assets.request("c");
    const [a, b] = [assets.request("a"), assets.request("b")];
    await until(() => expect(server.state.streaming).toBe(2));
    assets.cancel("a");
    await expect(a).rejects.toMatchObject({ code: "cancelled" });
    expect(Object.keys(assets.getView())).toEqual(["c", "b"]);
    await assets.clear();
    await expect(b).rejects.toMatchObject({ code: "cancelled" });
    await until(() => expect(server.state.streaming).toBe(0));
    expect(assets.getView()).toEqual({});
    expect(await store.get("c")).toBeUndefined();
  });

  it("a request right after clear downloads again instead of reading the old copy", async () => {
    const { server, assets } = await setup();
    server.put("a");
    await assets.request("a");
    const cleared = assets.clear();
    await assets.request("a");
    await cleared;
    expect(server.calls.filter(({ kind }) => kind === "stream")).toHaveLength(2);
  });

  it("can cancel from inside an event handler", async () => {
    const { server, assets } = await setup();
    server.put("a");
    assets.subscribe((event) => event.type === "started" && assets.cancel(event.id));
    await expect(assets.request("a")).rejects.toMatchObject({ code: "cancelled" });
    expect(server.calls).toEqual([]);
  });
});

describe("independence", () => {
  it("I1, I3 has no dependencies, no classes and no app code", () => {
    const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
    const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts"))
      .map((name) => readFileSync(`src/${name}`, "utf8"));
    expect(dependencies).toBeUndefined();
    sources.forEach((source) => {
      expect(source).not.toMatch(/^\s*(export )?(abstract )?class /m);
      const imports = [...source.matchAll(/^(?:import|export)[^;]* from "([^"]+)"/gm)].map(
        ([_all, from]) => from,
      );
      expect(imports.every((from) => from?.startsWith("."))).toBe(true);
    });
  });
});
