import { env } from "../env";
import { runInBackground } from "../lib/background";
import { log } from "../lib/logger";

/**
 * Asks the website to refresh its copy of the site data after an admin change. Runs after the
 * response; a failure is logged, and the website still picks the change up within 30 days, or at
 * its next restart.
 */
export function refreshWebsite(): void {
  const url = env.WEB_REVALIDATE_URL;
  const secret = env.REVALIDATE_SECRET;
  if (!url || !secret) return;
  runInBackground("website refresh", async () => {
    const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) log.warn("website refresh rejected", { status: r.status });
  });
}
