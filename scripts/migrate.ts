/**
 * Applies pending SQL migrations. Runs on every deploy before the new API version starts:
 *   npm run db:migrate            (development)
 *   node dist/scripts/migrate.js  (production container)
 */
import "../src/config/load-dotenv";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { dbSsl } from "../src/config/db-ssl";

// Works from source (scripts/) and from the bundle (dist/scripts/): the folder sits next to package.json.
const migrationsFolder = fileURLToPath(new URL(import.meta.url.includes("/dist/") ? "../../src/db/migrations" : "../src/db/migrations", import.meta.url));

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 1, ssl: dbSsl(), onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder });
    console.log("✓ migrations applied");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("✗ migration failed", err);
  process.exit(1);
});
