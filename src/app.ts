import { sql as dsql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { db } from "./db";
import { env } from "./env";
import { log } from "./lib/logger";
import { adminRoutes } from "./routes/admin";
import { authRoutes } from "./routes/auth";
import { publicRoutes } from "./routes/public";

/**
 * The Norey API.
 *
 *   /health          liveness + database check
 *   /v1/site         site text, packages and photos for the website
 *   /v1/availability days that cannot be requested
 *   /v1/bookings     booking requests from the website's form
 *   /v1/auth/*       staff sign-in for the admin
 *   /v1/admin/*      everything the admin reads and changes (signed-in staff only)
 */
export function createApp() {
  const app = new Hono();

  app.use("*", requestId());
  app.use("*", async (c, next) => {
    const start = performance.now();
    await next();
    if (c.req.path === "/health") return;
    log.info("request", { id: c.get("requestId"), method: c.req.method, path: c.req.path, status: c.res.status, ms: Math.round(performance.now() - start) });
  });
  app.use("*", secureHeaders({ crossOriginResourcePolicy: "same-site", xFrameOptions: "DENY" }));
  // Browsers may call the API only from the website and the admin. The admin's routes answer only
  // the admin's pages, with cookies (its sign-in); the public routes answer the website, without.
  // Otherwise a script on the website could read bookings with Yeron's cookie (same site).
  const common = { allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], allowHeaders: ["Content-Type"], maxAge: 600 };
  const adminCors = cors({ ...common, origin: (origin) => (env.ADMIN_URL && origin === env.ADMIN_URL ? origin : null), credentials: true });
  const publicCors = cors({ ...common, origin: (origin) => (origin === env.WEB_URL ? origin : null) });
  app.use("*", (c, next) => (/^\/v1\/(admin|auth)(\/|$)/.test(c.req.path) ? adminCors(c, next) : publicCors(c, next)));
  // 64 KB for every request, except photo uploads, which have their own limit (routes/admin.ts).
  const smallBodies = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ message: "Request too large." }, 413) });
  app.use("*", (c, next) => (c.req.method === "POST" && c.req.path === "/v1/admin/photos" ? next() : smallBodies(c, next)));

  app.get("/health", async (c) => {
    try {
      await db.execute(dsql`select 1`);
      return c.json({ status: "ok", time: new Date().toISOString() });
    } catch {
      return c.json({ status: "degraded", database: "unreachable" }, 503);
    }
  });

  app.route("/v1/auth", authRoutes);
  app.route("/v1/admin", adminRoutes);
  app.route("/v1", publicRoutes);

  app.notFound((c) => c.json({ message: "Not found." }, 404));
  app.onError((err, c) => {
    log.error("unhandled error", { id: c.get("requestId"), method: c.req.method, path: c.req.path, err });
    return c.json({ message: "Something went wrong on our side. Please try again." }, 500);
  });

  return app;
}
