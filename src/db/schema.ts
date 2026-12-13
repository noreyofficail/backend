import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/* ---------- admin (Yeron only) ---------- */

export const adminUsers = pgTable("admin_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: created(),
});

// The cookie holds a random token; only its SHA-256 is stored, so a database leak cannot sign anyone in.
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: created(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// Fixed-window counters for sign-in attempts and booking requests (key = purpose + IP).
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

/* ---------- photos ---------- */

export type MediaVariant = { width: number; height: number; key: string; bytes: number };

export const media = pgTable("media", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Folder name in storage; variants live at `${key}/${width}.webp`.
  key: text("key").notNull().unique(),
  originalName: text("original_name"),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  variants: jsonb("variants").$type<MediaVariant[]>().notNull(),
  alt: text("alt").notNull().default(""),
  // Credit line for stock photos (shown nowhere on the site; kept for the record).
  credit: text("credit"),
  createdAt: created(),
});

/* ---------- packages ---------- */

export const packages = pgTable(
  "packages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    priceBirr: integer("price_birr").notNull(),
    sort: integer("sort").notNull().default(0),
    isPick: boolean("is_pick").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),

    // Facts. Every list, table and sentence about what a package includes is built from these.
    cameras: integer("cameras").notNull(),
    recordingMaxMin: integer("recording_max_min").notNull(),
    episodeMinMin: integer("episode_min_min").notNull(),
    episodeMaxMin: integer("episode_max_min").notNull(),
    gimbal: boolean("gimbal").notNull().default(false),
    gallery: boolean("gallery").notNull().default(false),
    driveWithNames: boolean("drive_with_names").notNull().default(false),

    // Words.
    line: text("line").notNull(),
    glance: text("glance").notNull(),
    filmLine: text("film_line").notNull(),
    photoId: uuid("photo_id").references(() => media.id, { onDelete: "set null" }),

    updatedAt: updated(),
  },
  (t) => [
    check("packages_price_pos", sql`${t.priceBirr} > 0`),
    check("packages_cameras_range", sql`${t.cameras} between 1 and 3`),
    check("packages_episode_order", sql`${t.episodeMinMin} <= ${t.episodeMaxMin}`),
    check("packages_recording_pos", sql`${t.recordingMaxMin} > 0`),
  ],
);

/* ---------- bookings ---------- */

export const bookingStatus = pgEnum("booking_status", ["new", "confirmed", "done", "cancelled"]);
export const bookingRole = pgEnum("booking_role", ["couple", "family", "planner"]);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ref: text("ref").notNull().unique(), // short code shown to the customer, e.g. NR-7K3Q9
    status: bookingStatus("status").notNull().default("new"),

    weddingDate: date("wedding_date"), // null = "we haven't set a date yet"
    packageId: uuid("package_id").references(() => packages.id, { onDelete: "set null" }),
    // Snapshot at the time of the request, so later price edits never rewrite history.
    packageName: text("package_name"), // null = "help me choose"
    priceBirr: integer("price_birr"),

    venue: text("venue").notNull().default(""),
    city: text("city").notNull().default(""),
    whoSitsDown: text("who_sits_down").notNull().default(""),
    role: bookingRole("role").notNull(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),

    adminNotes: text("admin_notes").notNull().default(""),
    // What happened to the alerts: { email: "sent" | "off" | "failed", telegram: ... }
    alerts: jsonb("alerts").$type<Record<string, string>>().notNull().default({}),

    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index("bookings_date_idx").on(t.weddingDate),
    index("bookings_status_idx").on(t.status),
    index("bookings_created_idx").on(t.createdAt),
  ],
);

// Days Yeron is not taking bookings (holiday, already busy elsewhere).
export const blockedDates = pgTable("blocked_dates", {
  day: date("day").primaryKey(),
  reason: text("reason").notNull().default(""),
  createdAt: created(),
});

/* ---------- site text ---------- */

// One row per section (hero, voices, people, how, faq, contact, …). Each value is
// checked by its own zod schema in src/lib/content.ts before it is saved or shown.
export const content = pgTable("content", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updated(),
});
