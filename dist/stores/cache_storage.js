/** Cache Storage files everything under an address. This one is never requested */
const address = (id) => `https://imm-asset-stream.invalid/${encodeURIComponent(id)}`;
const cacheStorageStore = ({ namespace }) => {
    const name = `imm_asset_stream:${namespace}`;
    return {
        get: async (id) => (await (await caches.open(name)).match(address(id)))?.blob(),
        put: async (id, blob) => (await caches.open(name)).put(address(id), new Response(blob)),
        remove: async (id) => void (await (await caches.open(name)).delete(address(id))),
        clear: async () => void (await caches.delete(name)),
    };
};
export { cacheStorageStore };
