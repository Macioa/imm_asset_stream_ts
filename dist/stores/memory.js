const memoryStore = () => {
    const files = new Map();
    return {
        get: async (id) => files.get(id),
        put: async (id, blob) => void files.set(id, blob),
        remove: async (id) => void files.delete(id),
        clear: async () => files.clear(),
    };
};
export { memoryStore };
