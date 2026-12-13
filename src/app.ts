import { sql as dsql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { db } from "./db";
import { env } from "./env";
import { log } from "./lib/logger";
import { publicRoutes } from "./routes/public";

/**
 * The Norey API.
 *
 *   /health          liveness + database check
 *   /v1/site         site text, packages and photos for the website
 *   /v1/availability days that cannot be requested
 *   /v1/bookings     booking requests from the website's form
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
  // The website may call the public endpoints from the browser; nobody else.
  app.use("*", cors({ origin: env.WEB_URL, allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["Content-Type"], maxAge: 600 }));
  app.use("*", bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ message: "Request too large." }, 413) }));

  app.get("/health", async (c) => {
    try {
      await db.execute(dsql`select 1`);
      return c.json({ status: "ok", time: new Date().toISOString() });
    } catch {
      return c.json({ status: "degraded", database: "unreachable" }, 503);
    }
  });

  app.route("/v1", publicRoutes);

  app.notFound((c) => c.json({ message: "Not found." }, 404));
  app.onError((err, c) => {
    log.error("unhandled error", { id: c.get("requestId"), method: c.req.method, path: c.req.path, err });
    return c.json({ message: "Something went wrong on our side. Please try again." }, 500);
  });

  return app;
}
