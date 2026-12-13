// Before the tests: make sure the test database exists, apply the migrations and empty every table.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://norey:norey@127.0.0.1:5436/norey_test";
  const name = new URL(url).pathname.slice(1);
  if (!/^[a-z0-9_]*test[a-z0-9_]*$/.test(name)) throw new Error(`Refusing to wipe "${name}": the test database name must contain "test".`);

  const admin = postgres(url.replace(/\/[^/]*$/, "/postgres"), { max: 1, onnotice: () => {} });
  try {
    const [found] = await admin`select 1 from pg_database where datname = ${name}`;
    if (!found) await admin.unsafe(`create database "${name}"`);
  } finally {
    await admin.end();
  }

  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../db/migrations", import.meta.url)) });
    const tables = await client<{ t: string }[]>`select tablename as t from pg_tables where schemaname = 'public'`;
    if (tables.length) await client.unsafe(`truncate ${tables.map((r) => `"${r.t}"`).join(", ")} restart identity cascade`);
  } finally {
    await client.end();
  }
}
