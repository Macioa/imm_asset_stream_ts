import { plan } from "./schedule.js";
const createQueue = ({ state, get }, { start, pause }) => {
    const startWaiting = (id) => {
        const { status } = get(id) ?? {};
        if (status === "queued" || status === "paused")
            void start(id, schedule);
    }, runSchedule = () => {
        const { entries, maxActive } = state, ids = plan(entries, { maxActive, now: Date.now() });
        state.pending = false;
        ids.pause.forEach((id) => pause(id));
        ids.start.forEach(startWaiting);
    }, 
    /** Waits for the current code to finish, so requests made together are ranked together */
    schedule = () => {
        if (state.pending)
            return;
        state.pending = true;
        queueMicrotask(runSchedule);
    };
    return schedule;
};
export { createQueue };
