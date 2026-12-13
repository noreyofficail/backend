/* Staff sign-in for the admin. The cookie holds a random token; only its SHA-256 is stored, so a
   database leak cannot sign anyone in. Sessions last 30 days and end when the password changes. */
import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { db, schema } from "../db";
import { env } from "../env";

/* "__Host-" in production: browsers only accept it from this exact host, over https, for path /.
   Without it, any other app on app.aletcloud.com could set a norey_admin cookie for the shared
   parent domain that is sent first and shadows the real one, locking Yeron out. */
export const sessionCookie = () => (env.NODE_ENV === "production" ? "__Host-norey_admin" : "norey_admin");
const SESSION_DAYS = 30;
export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 200;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const secure = () => env.NODE_ENV === "production";

export const hashPassword = (password: string) => hash(password);

// Used when the email is unknown, so a wrong email takes as long as a wrong password.
let dummyHash: Promise<string> | null = null;
const getDummy = () => (dummyHash ??= hash("not-a-real-password-" + randomBytes(8).toString("hex")));

/** Checks email + password. Returns the admin's id, or null. */
export async function checkCredentials(email: string, password: string): Promise<string | null> {
  const [user] = await db.select().from(schema.adminUsers).where(eq(schema.adminUsers.email, email.trim().toLowerCase())).limit(1);
  const ok = await verify(user?.passwordHash ?? (await getDummy()), password).catch(() => false);
  return user && ok ? user.id : null;
}

export async function startSession(c: Context, userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(schema.sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, sql`now()`)); // tidy old ones
  setCookie(c, sessionCookie(), token, { httpOnly: true, secure: secure(), sameSite: "Lax", path: "/", expires: expiresAt });
}

export async function endSession(c: Context) {
  const token = getCookie(c, sessionCookie());
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
  deleteCookie(c, sessionCookie(), { path: "/", secure: secure() });
}

export type Admin = { id: string; email: string };
export type AdminEnv = { Variables: { admin: Admin } };

/** The signed-in admin, or null. */
export async function currentAdmin(c: Context): Promise<Admin | null> {
  const token = getCookie(c, sessionCookie());
  if (!token) return null;
  const [row] = await db
    .select({ id: schema.adminUsers.id, email: schema.adminUsers.email })
    .from(schema.sessions)
    .innerJoin(schema.adminUsers, eq(schema.sessions.userId, schema.adminUsers.id))
    .where(and(eq(schema.sessions.tokenHash, sha256(token)), gt(schema.sessions.expiresAt, sql`now()`)))
    .limit(1);
  return row ?? null;
}

/**
 * Changes must come from the admin's own pages. The session cookie alone is not enough: every app
 * on app.aletcloud.com counts as the same site as this API, so the browser would send the cookie
 * along with a request another app's page makes.
 */
export const fromAdmin = (c: Context) => Boolean(env.ADMIN_URL) && c.req.header("origin") === env.ADMIN_URL;

/** Every admin endpoint runs behind this. */
export const requireAdmin: MiddlewareHandler<AdminEnv> = async (c, next) => {
  if (!env.ADMIN_URL) return c.json({ message: "The admin is not switched on." }, 404);
  // Changes need the admin's Origin; reads may come without one (a page load), but never from another site's page.
  const origin = c.req.header("origin");
  const read = c.req.method === "GET" || c.req.method === "HEAD";
  if (read ? origin !== undefined && origin !== env.ADMIN_URL : !fromAdmin(c)) return c.json({ message: "This request did not come from the Norey admin." }, 403);
  const admin = await currentAdmin(c);
  if (!admin) return c.json({ message: "Please sign in again." }, 401);
  c.set("admin", admin);
  await next();
};
