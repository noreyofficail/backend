import { log } from "./logger";

/**
 * Work that runs after the HTTP response (Telegram notifications, cache refresh).
 * Tasks are tracked so a graceful shutdown can wait for them instead of dropping them.
 */
const pending = new Set<Promise<unknown>>();

export function runInBackground(label: string, task: () => Promise<unknown>): void {
  const p = Promise.resolve()
    .then(task)
    .catch((err) => log.error(`background task failed: ${label}`, { err }))
    .finally(() => pending.delete(p));
  pending.add(p);
}

/** Waits for in-flight background tasks, up to `timeoutMs`. */
export async function drainBackground(timeoutMs: number): Promise<void> {
  if (pending.size === 0) return;
  await Promise.race([Promise.allSettled([...pending]), new Promise((r) => setTimeout(r, timeoutMs))]);
}
