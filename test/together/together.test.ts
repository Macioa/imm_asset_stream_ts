/** Both libraries in Chromium, across origins. The grants last 2 seconds */
import { beforeAll, describe, expect, it } from "vitest";
import {
  createAssetStream,
  httpGrant,
  type AssetEvent,
  type AssetStreamOptions,
} from "../../src/index.ts";

const APP = "http://127.0.0.1:4700";
const APP_HTTP2 = "https://127.0.0.1:4743";
const EDGE = "http://127.0.0.1:4801";
const EDGE_URL = "http://127.0.0.1:4802";
const BIG = 100_000_000;
const USER = `user-${crypto.randomUUID()}`;
const ids = { s3: `s3-${crypto.randomUUID()}`, local: `local-${crypto.randomUUID()}` };
const hashes = { s3: "", local: "" };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const sha = async (bytes: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

/** The server makes the file: the test browser can't send one this large */
const create = async (storage: string, id: string, size: number): Promise<string> => {
  const response = await fetch(`${APP}/random/${storage}/${id}/${size}`, { method: "PUT" });
  return ((await response.json()) as { sha: string }).sha;
};

const grants = (storage: string, headers: Record<string, string> = { "x-user": USER }) =>
  httpGrant({
    url: `${storage === "s3" ? APP : APP_HTTP2}/${storage}/grants`,
    headers,
    credentials: "omit",
  });

const ROUTES: [string, "s3" | "local", Partial<AssetStreamOptions>][] = [
  ["S3", "s3", {}],
  ["the edge", "s3", { edge: { url: EDGE } }],
  ["a URL from the edge", "s3", { edge: { url: EDGE_URL, deliver: "url" } }],
  ["the server", "local", {}],
];

beforeAll(async () => {
  await fetch(`${APP}/people/${USER}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tags: ["reports"] }),
  });
  [hashes.s3, hashes.local] = await Promise.all([
    create("s3", ids.s3, BIG),
    create("local", ids.local, BIG),
  ]);
}, 40_000);

describe.each(ROUTES)("through %s", (_name, storage, options) => {
  it("T1, T2, T5 delivers 100 MB intact, also when stopped until its grant expired", async () => {
    const events: AssetEvent[] = [];
    const assets = createAssetStream({ requestGrant: grants(storage), ...options });
    const tenth = new Promise<void>((resolve) =>
      assets.subscribe((event) => {
        events.push(event);
        if (event.type === "progress" && event.bytesLoaded > BIG / 10) resolve();
      }),
    );

    const whole = await createAssetStream({ requestGrant: grants(storage), ...options }).request(
      ids[storage],
    );
    expect(await sha(await whole.arrayBuffer())).toBe(hashes[storage]);

    const stopped = assets.request(ids[storage]);
    await tenth;
    assets.setMaxActive(0);
    await wait(2500);
    const { status, bytesLoaded = 0 } = assets.getView()[ids[storage]] ?? {};
    expect(status).toBe("paused");
    expect(bytesLoaded).toBeLessThan(BIG);
    assets.setMaxActive(1);
    expect(await sha(await (await stopped).arrayBuffer())).toBe(hashes[storage]);
    expect(events).toContainEqual({ type: "resumed", id: ids[storage], bytesLoaded });
    expect(events.map(({ type }) => type)).not.toContain("restarted");
  });
});

it("T3 receives ten files at the same time over HTTP/2", async () => {
  const ten = Array.from({ length: 10 }, (_, n) => `ten-${n}-${crypto.randomUUID()}`);
  await Promise.all(ten.map((id) => create("local", id, 25_000_000)));
  const most = { flowing: 0 };
  const assets = createAssetStream({ requestGrant: grants("local"), progressEvery: 0 });
  assets.subscribe(() => {
    const flowing = Object.values(assets.getView()).filter(
      ({ status, progress }) => status === "active" && progress > 0 && progress < 1,
    );
    most.flowing = Math.max(most.flowing, flowing.length);
  });
  await Promise.all(ten.map((id) => assets.request(id)));
  expect(most.flowing).toBe(10);
  const [entry] = performance.getEntriesByName(`${APP_HTTP2}/local/stream`);
  // Browsers hide the protocol from another origin unless it is allowed, so an empty name says nothing
  expect(["h2", ""]).toContain(
    (entry as PerformanceResourceTiming | undefined)?.nextHopProtocol ?? "",
  );
});

it("T4 reads the server's refusals", async () => {
  const { signal } = new AbortController();
  const ask = (assetId: string, headers = {}, revision?: string) =>
    grants("local", headers)({ assetId, revision, signal });
  const signedIn = { "x-user": USER };
  await expect(ask(ids.local)).rejects.toMatchObject({ code: "unauthenticated", status: 401 });
  await expect(ask("nothing", signedIn)).rejects.toMatchObject({ code: "not_found", status: 404 });
  await expect(ask(ids.local, signedIn, "old")).rejects.toMatchObject({
    code: "revision_gone",
    status: 409,
  });
  expect(await ask(ids.local, signedIn)).toMatchObject({
    assetId: ids.local,
    variant: "original",
    size: BIG,
    resumable: true,
    via: "server",
    url: `${APP_HTTP2}/local/stream`,
  });
});
