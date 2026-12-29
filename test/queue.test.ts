import { describe, expect, it } from "vitest";
import { createAssetStream, type Grant } from "../src/index.ts";
import { compare, plan } from "../src/schedule.ts";
import { setup } from "./support/setup.ts";

const doneOrder = (events: { type: string; id?: string }[]) =>
  events.filter(({ type }) => type === "done").map(({ id }) => id);

/** Runs the requests one at a time behind a held file, and returns the order they finish in */
const finishOrder = async (requests: [string, number?][]) => {
  const { server, assets, events, until } = await setup({ maxActive: 1 });
  ["first", ...requests.map(([id]) => id)].forEach((id) => server.put(id));
  server.hold("first");
  const first = assets.request("first", { priority: 1000 });
  await until(() => expect(server.of("first", "stream")).toHaveLength(1));
  const rest = requests.map(([id, priority]) => assets.request(id, { priority }));
  server.release("first");
  await Promise.all([first, ...rest]);
  return doneOrder(events).slice(1).join(" ");
};

describe("order", () => {
  it("Q1 runs requests without a priority in the order they came", async () => {
    expect(await finishOrder([["c"], ["a"], ["b"], ["d"]])).toBe("c a b d");
  });

  it("Q2 puts any priority, even 0 or a negative one, before none", async () => {
    expect(await finishOrder([["none"], ["minus", -1], ["zero", 0], ["small", 0.001]])).toBe(
      "small zero minus none",
    );
  });

  it("Q3 compares decimals", async () => {
    expect(
      await finishOrder([
        ["a", 1],
        ["b", 1.25],
        ["c", 1.5],
      ]),
    ).toBe("c b a");
  });

  it("Q4 runs equal priorities in the order they came, and neither pauses the other", async () => {
    const { server, assets, events } = await setup({ maxActive: 1 });
    ["a", "b", "c"].forEach((id) => server.put(id));
    await Promise.all(["a", "b", "c"].map((id) => assets.request(id, { priority: 2 })));
    expect(doneOrder(events)).toEqual(["a", "b", "c"]);
    expect(events.some(({ type }) => type === "paused")).toBe(false);
  });

  it("Q4 an earlier arrival returning with an equal priority does not pause a running one", async () => {
    const { server, assets, until, inStatus, typesOf } = await setup({ maxActive: 1 });
    server.put("a");
    server.put("b");
    server.hold("a");
    server.hold("b");
    void assets.request("a");
    void assets.request("b", { priority: 1 });
    await until(() => expect(inStatus("active")).toBe("b"));
    assets.setPriority("b", undefined);
    await until(() => expect(server.of("b", "stream")).toHaveLength(1));
    expect(typesOf("b")).not.toContain("paused");
  });

  it("Q5 rejects a priority that is not a finite number and leaves the queue alone", async () => {
    const { server, assets, events } = await setup();
    server.put("a");
    await expect(assets.request("a", { priority: NaN })).rejects.toMatchObject({
      code: "invalid_priority",
    });
    await expect(assets.request("a", { priority: Infinity })).rejects.toMatchObject({
      code: "invalid_priority",
    });
    expect(events).toEqual([]);
    expect(assets.getView()).toEqual({});
  });

  it("a second request raises a priority but never lowers it", async () => {
    const { assets } = await setup({ maxActive: 0 });
    const priority = () => assets.getView().a?.priority;
    void assets.request("a", { priority: 2 });
    void assets.request("a", { priority: 1 });
    void assets.request("a");
    expect(priority()).toBe(2);
    void assets.request("a", { priority: 3 });
    expect(priority()).toBe(3);
    assets.setPriority("a", undefined);
    expect(priority()).toBe(null);
  });
});

describe("cap", () => {
  it("Q6 is 10 by default, counting downloads that wait for a grant", async () => {
    const waiting: ((grant: Grant) => void)[] = [];
    const assets = createAssetStream({
      requestGrant: () => new Promise((resolve) => waiting.push(resolve)),
    });
    Array.from({ length: 25 }, (_, n) => void assets.request(`a${n}`));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(waiting).toHaveLength(10);
    expect(
      Object.values(assets.getView()).filter(({ status }) => status === "active"),
    ).toHaveLength(10);
    await assets.clear();
  });

  it.each([1, 3, 20])("Q7 holds at %i", async (maxActive) => {
    const { server, assets } = await setup({ maxActive });
    const ids = Array.from({ length: 25 }, (_, n) => `a${n}`);
    ids.forEach((id) => server.put(id));
    await Promise.all(ids.map((id) => assets.request(id)));
    expect(server.state.mostStreaming).toBeLessThanOrEqual(maxActive);
  });

  it("Q7 lowering it pauses the lowest ranked", async () => {
    const { server, assets, inStatus, until } = await setup({ maxActive: 3 });
    ["a", "b", "c"].forEach((id) => {
      server.put(id);
      server.hold(id);
    });
    void assets.request("a");
    void assets.request("b", { priority: 1 });
    void assets.request("c", { priority: 2 });
    await until(() => expect(inStatus("active")).toBe("abc"));
    assets.setMaxActive(1);
    await until(() => expect([inStatus("active"), inStatus("paused")]).toEqual(["c", "ab"]));
    expect(() => assets.setMaxActive(1.5)).toThrow("whole number");
  });

  it("Q8 matches the plan's example with a cap of 2", async () => {
    const { server, assets, inStatus, until } = await setup({ maxActive: 2 });
    const state = () => [inStatus("active"), inStatus("paused"), inStatus("queued")];
    ["A", "B", "C", "D", "E"].forEach((id) => {
      server.put(id);
      server.hold(id);
    });
    ["A", "B", "C"].forEach((id) => void assets.request(id));
    await until(() => expect(state()).toEqual(["AB", "", "C"]));
    void assets.request("D", { priority: 1 });
    await until(() => expect(state()).toEqual(["AD", "B", "C"]));
    void assets.request("E", { priority: 1.5 });
    await until(() => expect(state()).toEqual(["DE", "AB", "C"]));
    server.release("E");
    await until(() => expect(state()).toEqual(["AD", "B", "C"]));
    server.release("D");
    await until(() => expect(state()).toEqual(["AB", "", "C"]));
  });

  it("Q9 holds through 1,000 random sequences", async () => {
    const pick = (n: number) => Math.floor(Math.random() * n);
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    const sequence = async () => {
      const cap = 1 + pick(4);
      const finishers = new Map<string, () => void>();
      const assets = createAssetStream({
        maxActive: cap,
        requestGrant: async ({ assetId }) => ({
          assetId,
          variant: "original",
          revision: "1",
          etag: '"1"',
          size: 1,
          contentType: "",
          resumable: true,
          via: "s3",
          url: `http://x/${assetId}`,
          token: "",
          expiresAt: "",
        }),
        fetch: async (url, init) => {
          const id = String(url).slice(9);
          await new Promise<void>((resolve, reject) => {
            finishers.set(id, resolve);
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          });
          return new Response("x");
        },
      });

      for (let step = 0; step < 12; step += 1) {
        const id = `a${pick(8)}`;
        const priority = pick(2) ? pick(5) / 2 : undefined;
        const act = [
          () => void assets.request(id, { priority }),
          () => void assets.request(id, { priority }),
          () => assets.setPriority(id, priority),
          () => finishers.get(id)?.(),
          () => assets.cancel(id),
        ][pick(5)];
        act?.();
        await settle();
        await settle();

        const entries = Object.values(assets.getView());
        const active = entries.filter(({ status }) => status === "active");
        const waiting = entries.filter(({ status }) => status === "queued" || status === "paused");
        const rank = (entry: { priority: number | null }) => entry.priority ?? -Infinity;
        expect(active.length).toBeLessThanOrEqual(cap);
        if (waiting.length) expect(active).toHaveLength(cap);
        if (waiting.length)
          expect(Math.min(...active.map(rank))).toBeGreaterThanOrEqual(
            Math.max(...waiting.map(rank)),
          );
      }
      await assets.clear();
    };

    await Promise.all(Array.from({ length: 1000 }, sequence));
  }, 30_000);
});

describe("plan", () => {
  it("I2 needs nothing but plain values", () => {
    const base = {
      ready: true,
      retryAt: undefined,
      order: 1,
      priority: undefined,
      status: "queued",
    } as const;
    expect(compare({ ...base, priority: 0 }, base)).toBeLessThan(0);
    expect(plan(new Map(), { maxActive: 1, now: 0 })).toEqual({ pause: [], start: [] });
  });
});
