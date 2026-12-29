/**
 * Decides which downloads should be active now. Any priority beats none, a higher number goes
 * first, and a tie never pauses a running download.
 *
 * @module src/schedule
 * @example
 * ```ts
 * import { plan } from "./schedule.ts";
 * const { start, pause } = plan(entries, { maxActive: 10, now: Date.now() });
 * ```
 */
import type { Entries, StreamEntry } from "./types.ts";

type Ranked = Pick<StreamEntry, "status" | "priority" | "order" | "ready" | "retryAt">;

const compare = (a: Ranked, b: Ranked) =>
  Number(b.priority !== undefined) - Number(a.priority !== undefined) ||
  (b.priority ?? 0) - (a.priority ?? 0) ||
  Number(b.status === "active") - Number(a.status === "active") ||
  a.order - b.order;

const canRun = ({ status, ready, retryAt }: Ranked, now: number) =>
  status === "active" ||
  ((status === "queued" || status === "paused") && ready && (retryAt ?? 0) <= now);

/** The ids to pause and the ids to start, most important first */
const plan = (entries: Entries, { maxActive, now }: { maxActive: number; now: number }) => {
  const wanted = [...entries]
      .filter(([_id, entry]) => canRun(entry, now))
      .sort(([_a, a], [_b, b]) => compare(a, b))
      .slice(0, maxActive),
    wantedIds = new Set(wanted.map(([id]) => id));

  return {
    pause: [...entries]
      .filter(([id, entry]) => entry.status === "active" && !wantedIds.has(id))
      .map(([id]) => id),
    start: wanted.filter(([_id, entry]) => entry.status !== "active").map(([id]) => id),
  };
};

const isPriority = (priority: number | undefined) =>
  priority === undefined || Number.isFinite(priority);

/** The higher of two priorities, where any priority beats none */
const higher = (a: number | undefined, b: number | undefined) =>
  a === undefined || b === undefined ? (a ?? b) : Math.max(a, b);

export { compare, higher, isPriority, plan };
