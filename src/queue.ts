/**
 * Starts and pauses runs so that the most important downloads are the active ones.
 *
 * @module src/queue
 * @example
 * ```ts
 * import { createQueue } from "./queue.ts";
 * const schedule = createQueue(shared, createRun(shared, options));
 * schedule();
 * ```
 */
import type { Run } from "./run.ts";
import { plan } from "./schedule.ts";
import type { SharedState } from "./state.ts";

const createQueue = ({ state, get }: SharedState, { start, pause }: Run) => {
  const startWaiting = (id: string) => {
      const { status } = get(id) ?? {};
      if (status === "queued" || status === "paused") void start(id, schedule);
    },
    runSchedule = () => {
      const { entries, maxActive } = state,
        ids = plan(entries, { maxActive, now: Date.now() });
      state.pending = false;
      ids.pause.forEach((id) => pause(id));
      ids.start.forEach(startWaiting);
    },
    /** Waits for the current code to finish, so requests made together are ranked together */
    schedule = () => {
      if (state.pending) return;
      state.pending = true;
      queueMicrotask(runSchedule);
    };

  return schedule;
};

export { createQueue };
