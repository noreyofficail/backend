import { eq, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db, schema } from "../db";
import { env } from "../env";
import { log } from "../lib/logger";
import { birr } from "../lib/packages";
import type { CreatedBooking } from "./bookings";

type Status = "sent" | "off" | "failed";

const longDate = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Not set yet";

/** The same plain-text summary for email and Telegram. */
export function bookingSummary(b: CreatedBooking): string {
  return [
    `New booking request ${b.ref}`,
    "",
    `Date: ${longDate(b.weddingDate)}`,
    `Package: ${b.packageName ? `${b.packageName} (${birr(b.priceBirr ?? 0)} birr)` : "Help me choose"}`,
    `Name: ${b.name}`,
    `Phone: ${b.phone}`,
    `I am: ${b.role}`,
    `Venue: ${b.venue || "Not booked yet"}`,
    `City: ${b.city || "—"}`,
    // Typed by the visitor, so it goes last and indented: it cannot pass for one of the lines above.
    ...(b.whoSitsDown ? ["", "Who should sit down (their words):", ...b.whoSitsDown.split("\n").map((l) => `  ${l}`)] : []),
  ]
    .filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "")
    .join("\n")
    .trim();
}

async function sendEmail(b: CreatedBooking): Promise<Status> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, BOOKING_ALERT_TO } = env;
  if (!SMTP_HOST || !BOOKING_ALERT_TO) return "off";
  const port = Number(SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  await transport.sendMail({
    from: MAIL_FROM || SMTP_USER,
    to: BOOKING_ALERT_TO,
    subject: `New booking request ${b.ref}${b.weddingDate ? ` · ${b.weddingDate}` : ""}`,
    text: bookingSummary(b),
  });
  return "sent";
}

async function sendTelegram(b: CreatedBooking): Promise<Status> {
  const { TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = env;
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return "off";
  const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // Plain text (no parse_mode), so nothing a visitor typed can change the formatting.
    body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: bookingSummary(b), disable_web_page_preview: true }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Telegram answered ${r.status}`);
  return "sent";
}

const attempt = async (name: string, fn: () => Promise<Status>): Promise<Status> => {
  try {
    return await fn();
  } catch (e) {
    // Log the failure without the message body (it holds the customer's details).
    log.error(`booking alert by ${name} failed`, { reason: e instanceof Error ? e.message : String(e) });
    return "failed";
  }
};

/** Sends both alerts and records what happened on the booking, so the admin can show it. */
export async function sendBookingAlerts(b: CreatedBooking) {
  const [email, telegram] = await Promise.all([attempt("email", () => sendEmail(b)), attempt("telegram", () => sendTelegram(b))]);
  await db
    .update(schema.bookings)
    .set({ alerts: { email, telegram }, updatedAt: sql`now()` })
    .where(eq(schema.bookings.id, b.id));
  return { email, telegram };
}
