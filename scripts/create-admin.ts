/* Creates Yeron's admin account, or sets a new password if it already exists.
   Usage: DATABASE_URL=... npm run admin:create -- yeron@example.com
   On AletCloud, turn on the database's public access, use its external connection string, then turn it off again.
   The password is typed (hidden) at the prompt, or passed in ADMIN_PASSWORD for automation. */
import { createInterface } from "node:readline";
import { hash } from "@node-rs/argon2";
import { count, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
import * as schema from "../src/db/schema";

const ssl = process.env.DATABASE_SSL === "require" ? "require" : process.env.DATABASE_SSL === "prefer" ? "prefer" : false;

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    let muted = false;
    out._writeToOutput = (s: string) => { if (!muted) out.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer); });
    muted = true;
  });
}

async function main() {
  const email = z.email().parse((process.argv[2] || process.env.ADMIN_EMAIL || "").trim().toLowerCase());
  let password = process.env.ADMIN_PASSWORD ?? "";
  if (!password) {
    password = await askHidden("Password (at least 12 characters): ");
    const again = await askHidden("Type it again: ");
    if (password !== again) throw new Error("The two passwords are different.");
  }
  if (password.length < 12) throw new Error("Use at least 12 characters.");
  if (password.length > 200) throw new Error("Use at most 200 characters (the sign-in accepts no more).");

  const sql = postgres(url!, { max: 1, ssl });
  const db = drizzle(sql, { schema });
  try {
    const passwordHash = await hash(password);
    const [existing] = await db.select().from(schema.adminUsers).where(eq(schema.adminUsers.email, email)).limit(1);
    if (existing) {
      await db.update(schema.adminUsers).set({ passwordHash }).where(eq(schema.adminUsers.id, existing.id));
      await db.delete(schema.sessions).where(eq(schema.sessions.userId, existing.id)); // sign out everywhere
      console.log(`Password changed for ${email}. All sessions were signed out.`);
      return;
    }
    const [{ n }] = await db.select({ n: count() }).from(schema.adminUsers);
    if (n > 0) throw new Error("An admin already exists. The site has one admin (Yeron); use that email to change the password.");
    await db.insert(schema.adminUsers).values({ email, passwordHash });
    console.log(`Admin created: ${email}`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
