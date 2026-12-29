/** A server and a stream manager for one test, with every event recorded */
import { onTestFinished, vi } from "vitest";
import {
  createAssetStream,
  httpGrant,
  type AssetEvent,
  type AssetStreamOptions,
} from "../../src/index.ts";
import { startServer } from "./asset_server.ts";

type SetupOptions = Partial<AssetStreamOptions> & { server?: Parameters<typeof startServer>[0] };

const setup = async ({ server: serverOptions, ...options }: SetupOptions = {}) => {
  const server = await startServer(serverOptions);
  const events: AssetEvent[] = [];
  const assets = createAssetStream({
    requestGrant: httpGrant({ url: `${server.url}/grants` }),
    retryBase: 5,
    progressEvery: 0,
    ...options,
  });
  assets.subscribe((event) => events.push(event));
  onTestFinished(async () => {
    await assets.clear();
    await server.close();
  });

  const inStatus = (status: string) =>
    Object.entries(assets.getView())
      .filter(([_id, entry]) => entry.status === status)
      .map(([id]) => id)
      .sort()
      .join("");
  const until = (check: () => void) => vi.waitFor(check, { timeout: 4000, interval: 5 });
  const typesOf = (id: string) =>
    events.filter((event) => "id" in event && event.id === id).map(({ type }) => type);

  return { server, assets, events, inStatus, until, typesOf };
};

export { setup };
