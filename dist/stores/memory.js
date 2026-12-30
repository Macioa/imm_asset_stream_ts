const memoryStore = () => {
    const files = new Map();
    return {
        get: async (id) => files.get(id),
        put: async (id, blob) => void files.set(id, blob),
        clear: async () => files.clear(),
    };
};
export { memoryStore };
