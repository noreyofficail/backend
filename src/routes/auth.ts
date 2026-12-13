import { verify } from "@node-rs/argon2";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db, schema } from "../db";
import { env } from "../env";
import { checkCredentials, endSession, fromAdmin, hashPassword, MAX_PASSWORD, MIN_PASSWORD, requireAdmin, startSession, type AdminEnv } from "../lib/auth";
import { clearHits, hit } from "../lib/rate-limit";
import { clientIp, ipBucket } from "../lib/request";

const noStore = { "Cache-Control": "no-store" };

/**
 * Staff sign-in for the admin (cookie set by this API, sent by the admin's pages with
 * `credentials: "include"`).
 *   POST /v1/auth/login     { email, password }
 *   POST /v1/auth/logout
 *   GET  /v1/auth/me        { email } or 401
 *   POST /v1/auth/password  { current, next }: signs out every other session
 */
export const authRoutes = new Hono<AdminEnv>()
  .post("/login", async (c) => {
    if (!env.ADMIN_URL) return c.json({ message: "The admin is not switched on." }, 404, noStore);
    if (!fromAdmin(c)) return c.json({ message: "This request did not come from the Norey admin." }, 403, noStore);
    const body = (await c.req.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase().slice(0, 200) : "";
    // longer than any password that can be set: wrong, without the slow check (not cut short)
    const password = typeof body?.password === "string" && body.password.length <= MAX_PASSWORD ? body.password : "";
    const ip = ipBucket(clientIp(c.req.raw.headers, env.TRUSTED_PROXY_HOPS));
    // 10 tries per 15 minutes from one connection. There is deliberately no limit per email: the
    // email is public, so anyone could use such a limit to keep Yeron locked out. A wrong guess
    // costs a slow password check, and admin passwords are at least 12 characters.
    if (!(await hit(`login-ip:${ip}`, 10, 900))) return c.json({ message: "Too many attempts. Wait 15 minutes and try again." }, 429, noStore);
    const userId = email && password ? await checkCredentials(email, password) : null;
    if (!userId) return c.json({ message: "That email and password don't match." }, 401, noStore);
    await clearHits(`login-ip:${ip}`);
    await startSession(c, userId);
    return c.json({ email }, 200, noStore);
  })

  .post("/logout", async (c) => {
    if (!fromAdmin(c)) return c.json({ message: "This request did not come from the Norey admin." }, 403, noStore);
    await endSession(c);
    return c.json({ ok: true }, 200, noStore);
  })

  .get("/me", requireAdmin, (c) => c.json({ email: c.get("admin").email }, 200, noStore))

  .post("/password", requireAdmin, async (c) => {
    const parsed = z
      .object({ current: z.string().max(MAX_PASSWORD), next: z.string().min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters.`).max(MAX_PASSWORD, `Use at most ${MAX_PASSWORD} characters.`) })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ message: parsed.error.issues[0]?.message ?? "Please check the form." }, 400, noStore);
    const admin = c.get("admin");
    // A stolen session must not be able to guess the current password and take the account over.
    if (!(await hit(`password:${admin.id}`, 5, 900))) return c.json({ message: "Too many attempts. Wait 15 minutes and try again." }, 429, noStore);
    const [user] = await db.select().from(schema.adminUsers).where(eq(schema.adminUsers.id, admin.id)).limit(1);
    if (!user || !(await verify(user.passwordHash, parsed.data.current).catch(() => false))) return c.json({ message: "Your current password is not right." }, 400, noStore);
    await clearHits(`password:${admin.id}`);
    await db.update(schema.adminUsers).set({ passwordHash: await hashPassword(parsed.data.next) }).where(eq(schema.adminUsers.id, admin.id));
    await db.delete(schema.sessions).where(eq(schema.sessions.userId, admin.id)); // signs out every device…
    await startSession(c, admin.id); // …except this one
    return c.json({ ok: true }, 200, noStore);
  });
