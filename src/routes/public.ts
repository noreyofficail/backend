import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { env } from "../env";
import { runInBackground } from "../lib/background";
import { ISO_MONTH } from "../lib/dates";
import { hit } from "../lib/rate-limit";
import { log } from "../lib/logger";
import { cleanIp, clientIp, describeIp, ipBucket } from "../lib/request";
import { bookingInput, createBooking, SPAM_NOTE, unavailableInMonth } from "../services/bookings";
import { sendBookingAlerts } from "../services/notify";
import { getSiteData } from "../services/site-data";

const noStore = { "Cache-Control": "no-store" };

/** For the logs: a short tag that is the same for the same address on the same day, so two lines
    with one tag came from one rate-limit bucket. Someone reading the logs can't turn it back into
    the address; someone who also holds the server's secret could (the rate-limit table keeps full
    addresses anyway). The key is derived from that secret, so it is never used as is for two jobs. */
const TAG_KEY = createHmac("sha256", env.WEB_PROXY_SECRET).update("norey booking log tag").digest();
const visitorTag = (ip: string) =>
  createHmac("sha256", TAG_KEY).update(`${new Date().toISOString().slice(0, 10)}|${ip}`).digest("hex").slice(0, 8);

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

    // In the log: the shortened address, whether it is a proxy's own (see describeIp), and a tag
    // that tells different visitors apart, so a shared rate limit shows up.
    const ip = ipBucket(visitorIp(c.req.raw.headers));
    const seen = { visitor: describeIp(ip).masked, kind: describeIp(ip).kind, tag: visitorTag(ip) };
    log.info("booking request", seen);

    const raw = await c.req.json().catch(() => null);
    if (!raw || typeof raw !== "object") return c.json({ message: "Please check the details." }, 400, noStore);
    const parsed = bookingInput.safeParse(raw);
    if (!parsed.success) return c.json({ message: parsed.error.issues[0]?.message ?? "Please check the details." }, 400, noStore);

    // The hidden field is filled by bots, but also by some phones' autofill and password managers.
    // So the request is kept, marked for Yeron to judge, without alerts: a lost customer costs more
    // than a spam entry in the admin. These have their own limits, so a bot never uses up a real
    // visitor's turns, and at most 20 an hour are kept from everyone together.
    const suspect = Boolean(parsed.data.website);

    // Counted only for well-formed requests, so a typo the visitor corrects doesn't use up their turns.
    if (!(await hit(`${suspect ? "booking-suspect" : "booking"}:${ip}`, 5, 60 * 60))) {
      log.warn("booking limit reached", { ...seen, suspect });
      return c.json({ message: "Too many requests." }, 429, noStore);
    }
    // Past the cap the visitor is told it didn't go through (the form then offers WhatsApp), so a
    // real person whose phone filled the field is never shown a false "sent".
    if (suspect && !(await hit("booking-suspect:all", 20, 60 * 60))) {
      log.warn("suspect booking refused: hourly cap reached", seen);
      return c.json({ message: "Too many requests." }, 429, noStore);
    }

    const booking = await createBooking(
      parsed.data,
      suspect ? { skipAlerts: true, note: SPAM_NOTE } : {},
    );
    if (booking === "date_taken") return c.json({ error: "date_taken", message: "That day has just been booked." }, 409, noStore);
    if (booking === "package_gone")
      return c.json({ error: "package_gone", message: "That package is no longer offered. Please go back and choose another." }, 400, noStore);

    if (!suspect) runInBackground("booking alerts", () => sendBookingAlerts(booking));
    return c.json({ ref: booking.ref }, 201, noStore);
  });
