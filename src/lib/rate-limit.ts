import { sql } from "drizzle-orm";
import { db } from "../db";

/**
 * Counts hits per key in a fixed window, in the database so it holds across restarts and
 * several server processes. Returns false once the limit is passed.
 */
export async function hit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const rows = await db.execute<{ count: number }>(sql`
    insert into rate_limits (key, count, reset_at)
    values (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
    on conflict (key) do update set
      count = case when rate_limits.reset_at <= now() then 1 else rate_limits.count + 1 end,
      reset_at = case when rate_limits.reset_at <= now() then excluded.reset_at else rate_limits.reset_at end
    returning count`);
  // Now and then, clear out windows that ended long ago.
  if (Math.random() < 0.02) await db.execute(sql`delete from rate_limits where reset_at < now() - interval '1 day'`);
  return Number(rows[0]?.count ?? 0) <= limit;
}

/** Forgets a key's hits (after a successful sign-in). */
export async function clearHits(key: string): Promise<void> {
  await db.execute(sql`delete from rate_limits where key = ${key}`);
}
