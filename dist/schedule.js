const compare = (a, b) => Number(b.priority !== undefined) - Number(a.priority !== undefined) ||
    (b.priority ?? 0) - (a.priority ?? 0) ||
    Number(b.status === "active") - Number(a.status === "active") ||
    a.order - b.order;
const canRun = ({ status, ready, retryAt }, now) => status === "active" ||
    ((status === "queued" || status === "paused") && ready && (retryAt ?? 0) <= now);
/** The ids to pause and the ids to start, most important first */
const plan = (entries, { maxActive, now }) => {
    const wanted = [...entries]
        .filter(([_id, entry]) => canRun(entry, now))
        .sort(([_a, a], [_b, b]) => compare(a, b))
        .slice(0, maxActive), wantedIds = new Set(wanted.map(([id]) => id));
    return {
        pause: [...entries]
            .filter(([id, entry]) => entry.status === "active" && !wantedIds.has(id))
            .map(([id]) => id),
        start: wanted.filter(([_id, entry]) => entry.status !== "active").map(([id]) => id),
    };
};
const isPriority = (priority) => priority === undefined || Number.isFinite(priority);
/** The higher of two priorities, where any priority beats none */
const higher = (a, b) => a === undefined || b === undefined ? (a ?? b) : Math.max(a, b);
export { compare, higher, isPriority, plan };
