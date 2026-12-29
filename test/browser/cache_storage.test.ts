/** The Cache Storage store in a real browser */
import { expect, it } from "vitest";
import { cacheStorageStore, createAssetStream, type Grant } from "../../src/index.ts";

/** A new manager with the same store is what a page has after a reload */
const visit = (namespace: string) => {
  const calls: string[] = [];
  const assets = createAssetStream({
    store: cacheStorageStore({ namespace }),
    requestGrant: async ({ assetId }) => {
      calls.push(assetId);
      return {
        url: "http://files.test/",
        etag: "1",
        revision: "1",
        size: 4,
        via: "s3",
        contentType: "text/plain",
      } as Grant;
    },
    fetch: async () => new Response("file"),
  });
  return { assets, calls };
};

it("D5 keeps files through a reload", async () => {
  const first = visit("d5");
  await first.assets.request("a/b?c");
  await first.assets.request("a/b?c");
  const second = visit("d5");
  const blob = await second.assets.request("a/b?c");
  expect([await blob.text(), blob.type]).toEqual(["file", "text/plain"]);
  expect([first.calls, second.calls]).toEqual([["a/b?c"], []]);
  await second.assets.clear();
});

it("D6 keeps users apart, and clear removes the files", async () => {
  await visit("ann").assets.request("a");
  const bob = visit("bob");
  await bob.assets.request("a");
  expect(bob.calls).toEqual(["a"]);

  await bob.assets.clear();
  const [annAgain, bobAgain] = [visit("ann"), visit("bob")];
  await Promise.all([annAgain.assets.request("a"), bobAgain.assets.request("a")]);
  expect([annAgain.calls, bobAgain.calls]).toEqual([[], ["a"]]);
  await Promise.all([annAgain.assets.clear(), bobAgain.assets.clear()]);
});
