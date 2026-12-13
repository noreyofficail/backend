import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { env } from "../env";
import { runInBackground } from "../lib/background";
import { ISO_MONTH } from "../lib/dates";
import { hit } from "../lib/rate-limit";
import { cleanIp, clientIp, ipBucket } from "../lib/request";
import { bookingInput, createBooking, unavailableInMonth } from "../services/bookings";
import { sendBookingAlerts } from "../services/notify";
import { getSiteData } from "../services/site-data";

const noStore = { "Cache-Control": "no-store" };

const sameSecret = (given: string, wanted: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(wanted);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * The visitor a request is for. The website's server forwards visitors' requests with the shared
 * secret and the visitor's address; anything else is judged by its own address.
 */
const visitorIp = (headers: Headers): string => {
  const auth = headers.get("authorization") ?? "";
  if (auth.startsWith("Bearer ") && sameSecret(auth.slice(7), env.WEB_PROXY_SECRET)) return cleanIp(headers.get("x-visitor-ip")) ?? "unknown";
  return clientIp(headers, env.TRUSTED_PROXY_HOPS);
};

export const publicRoutes = new Hono()
  /** Everything the public pages show: site text, active packages and their photos. */
  .get("/site", async (c) => c.json(await getSiteData(), 200, noStore))

  /** Days in a month that cannot be requested. No names, no booking details. */
  .get("/availability", async (c) => {
    const month = c.req.query("month") ?? "";
    const [y, m] = month.split("-").map(Number);
    if (!ISO_MONTH.test(month) || m < 1 || m > 12 || y < 2000 || y > 2100) return c.json({ message: "Use ?month=YYYY-MM" }, 400, noStore);
    return c.json({ unavailable: await unavailableInMonth(month) }, 200, noStore);
  })

  /** A booking request from the website's form. */
  .post("/bookings", async (c) => {
    // Browsers may only send this from the website itself (the website's server sends no Origin).
    const origin = c.req.header("origin");
    if (origin && origin !== env.WEB_URL) return c.json({ message: "Not allowed." }, 403, noStore);

    const raw = await c.req.json().catch(() => null);
    if (!raw || typeof raw !== "object") return c.json({ message: "Please check the details." }, 400, noStore);
    const parsed = bookingInput.safeParse(raw);
    if (!parsed.success) return c.json({ message: parsed.error.issues[0]?.message ?? "Please check the details." }, 400, noStore);

    // A bot filled the hidden field: answer as if it worked, save nothing.
    if (parsed.data.website) return c.json({ ref: "NR-THANKS" }, 201, noStore);

    // Counted only for well-formed requests, so a typo the visitor corrects doesn't use up their turns.
    const ip = ipBucket(visitorIp(c.req.raw.headers));
    if (!(await hit(`booking:${ip}`, 5, 60 * 60))) return c.json({ message: "Too many requests." }, 429, noStore);

    const booking = await createBooking(parsed.data);
    if (booking === "date_taken") return c.json({ error: "date_taken", message: "That day has just been booked." }, 409, noStore);
    if (booking === "package_gone")
      return c.json({ error: "package_gone", message: "That package is no longer offered. Please go back and choose another." }, 400, noStore);

    runInBackground("booking alerts", () => sendBookingAlerts(booking));
    return c.json({ ref: booking.ref }, 201, noStore);
  });
