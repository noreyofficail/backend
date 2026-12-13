import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { dbSsl } from "../config/db-ssl";
import { env } from "../env";
import * as schema from "./schema";

/** One connection pool per process. */
export const sql = postgres(env.DATABASE_URL, {
  max: env.DATABASE_POOL_MAX,
  ssl: dbSsl(env.DATABASE_SSL),
  idle_timeout: 20,
  connect_timeout: 10,
  onnotice: () => {},
});

export const db = drizzle(sql, { schema });
export { schema };
