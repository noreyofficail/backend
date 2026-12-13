import { randomInt } from "node:crypto";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import { contentSchemas } from "../lib/content";
import { isBookableDate, monthRange } from "../lib/dates";

// Single-line fields: line breaks and other control characters become spaces, so a visitor
// cannot add lines that look like part of the alert message.
// Also covers C1 controls (incl. NEL) and text-direction overrides.
// eslint-disable-next-line no-control-regex -- removing control characters is the point
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").trim();
const multiLine = (s: string) =>
  s
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n")
    // eslint-disable-next-line no-control-regex -- removing control characters is the point
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .trim();

export const bookingInput = z.object({
  date: z.string().nullable().refine((d) => d === null || isBookableDate(d), "Pick a date from tomorrow up to three years ahead."),
  package: z.string().max(40).nullable(),
  venue: z.string().max(160).transform(oneLine).default(""),
  city: z.string().max(80).transform(oneLine).default(""),
  who: z.string().max(1000).transform(multiLine).default(""),
  role: z.enum(["couple", "family", "planner"]),
  name: z.string().max(80).transform(oneLine).pipe(z.string().min(2, "Please tell us your name.")),
  // A number copied from WhatsApp or the contacts app can carry invisible direction marks
  // (U+202A…U+202C, U+200E) and typographic dashes; they are dropped or made plain first.
  phone: z
    .string()
    .max(60)
    .transform(cleanPhone)
    .pipe(
      z
        .string()
        .max(30)
        .regex(/^[+\d\s().-]+$/, "Use digits only, for example +251 9…")
        .refine((p) => {
          const n = p.replace(/\D/g, "").length;
          return n >= 9 && n <= 15;
        }, "That phone number looks too short or too long."),
    ),
  // Honeypot: hidden from people, so anything typed here came from a bot.
  website: z.string().max(200).default(""),
});
/** Starts the private note on a booking whose hidden spam-trap field was filled. The admin
    recognises flagged bookings by it (admin/src/pages/Bookings.tsx), and the red count skips them. */
export const SPAM_NOTE = "Possible spam: the hidden spam-trap field was filled (a bot, or the phone's autofill). Check before replying.";
export const SPAM_PREFIX = "Possible spam";

/** Invisible formatting characters removed, dashes made plain, spaces at the ends trimmed. */
export function cleanPhone(p: string): string {
  return p.replace(/\p{Cf}/gu, "").replace(/[\u2010-\u2015\u2212]/g, "-").trim();
}
export type BookingInput = z.infer<typeof bookingInput>;

const REF_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O, 1/I/L
const newRef = () => "NR-" + Array.from({ length: 5 }, () => REF_CHARS[randomInt(REF_CHARS.length)]).join("");

async function dailyCapacity(): Promise<number> {
  const [row] = await db.select({ value: schema.content.value }).from(schema.content).where(eq(schema.content.key, "booking")).limit(1);
  const parsed = contentSchemas.booking.safeParse(row?.value);
  return parsed.success ? parsed.data.dailyCapacity : 1;
}

/** Days in a month that cannot be requested: blocked by Yeron, or already full of confirmed weddings. */
export async function unavailableInMonth(month: string): Promise<string[]> {
  const [from, to] = monthRange(month);
  const cap = await dailyCapacity();
  const [blocked, full] = await Promise.all([
    db.select({ day: schema.blockedDates.day }).from(schema.blockedDates).where(and(gte(schema.blockedDates.day, from), lte(schema.blockedDates.day, to))),
    db
      .select({ day: schema.bookings.weddingDate })
      .from(schema.bookings)
      .where(and(eq(schema.bookings.status, "confirmed"), gte(schema.bookings.weddingDate, from), lte(schema.bookings.weddingDate, to)))
      .groupBy(schema.bookings.weddingDate)
      .having(sql`count(*) >= ${cap}`),
  ]);
  return [...new Set([...blocked.map((b) => b.day), ...full.map((f) => f.day!).filter(Boolean)])].sort();
}

export async function isDayAvailable(day: string): Promise<boolean> {
  return !(await unavailableInMonth(day.slice(0, 7))).includes(day);
}

export type CreatedBooking = typeof schema.bookings.$inferSelect;

/** Saves a request, or says why it cannot: the day was taken, or the package is no longer offered. */
/** `note` goes into the private notes (a booking that tripped the spam trap); such bookings get no alerts. */
export async function createBooking(input: BookingInput, opts: { note?: string; skipAlerts?: boolean } = {}): Promise<CreatedBooking | "date_taken" | "package_gone"> {
  if (input.date && !(await isDayAvailable(input.date))) return "date_taken";

  const pkg = input.package
    ? (await db.select().from(schema.packages).where(and(eq(schema.packages.slug, input.package), eq(schema.packages.isActive, true))).limit(1))[0]
    : undefined;
  if (input.package && !pkg) return "package_gone";

  for (let attempt = 0; attempt < 5; attempt++) {
    const rows = await db
      .insert(schema.bookings)
      .values({
        ref: newRef(),
        weddingDate: input.date,
        packageId: pkg?.id ?? null,
        packageName: pkg?.name ?? null,
        priceBirr: pkg?.priceBirr ?? null,
        venue: input.venue,
        city: input.city,
        whoSitsDown: input.who,
        role: input.role,
        name: input.name,
        phone: input.phone,
        adminNotes: opts.note ?? "",
        alerts: opts.skipAlerts ? { email: "skipped", telegram: "skipped" } : { email: "pending", telegram: "pending" },
      })
      .onConflictDoNothing({ target: schema.bookings.ref })
      .returning();
    if (rows[0]) return rows[0];
  }
  throw new Error("Could not create a unique booking reference");
}
