/* Everything the staff admin reads and changes. A port of the monolith's admin actions: the rules
   (one confirmation per day at a time, one "Most chosen" package, photos in use can't be deleted,
   site text checked against its schema) are unchanged. Every route runs behind requireAdmin. */
import { and, asc, count, desc, eq, gte, lte, ne, notLike, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { db, schema } from "../db";
import { requireAdmin, type AdminEnv } from "../lib/auth";
import { contentKeys, contentSchemas, defaultContent, type ContentKey } from "../lib/content";
import { ISO_MONTH, isRealDate, monthRange, todayInAddis } from "../lib/dates";
import { log } from "../lib/logger";
import { bookingLine, TEXT_TOKENS } from "../lib/packages";
import { SPAM_PREFIX } from "../services/bookings";
import { refreshWebsite } from "../services/revalidate";
import { deleteImage, ImageError, MAX_UPLOAD_BYTES, mediaUrl, saveImage } from "../services/storage";

const noStore = { "Cache-Control": "no-store" };
const STATUSES = ["new", "confirmed", "done", "cancelled"] as const;
const UUID = z.uuid();

const firstIssue = (e: z.ZodError) => {
  const i = e.issues[0];
  return i ? `${i.path.length ? i.path.join(" › ") + ": " : ""}${i.message}` : "Please check the form.";
};
const bad = (c: Context, message: string, status: 400 | 404 | 409 | 413 = 400) => c.json({ message }, status, noStore);
const body = (c: Context) => c.req.json().catch(() => null) as Promise<unknown>;

/** The smallest stored size, for thumbnails in the admin. */
const thumbOf = (m: typeof schema.media.$inferSelect) => mediaUrl([...m.variants].sort((a, b) => a.width - b.width)[0].key);

/** Where a photo is used, in words Yeron recognises. Empty means it is safe to delete. */
async function photoUses(id: string): Promise<string[]> {
  const [pk, ct] = await Promise.all([
    db.select({ name: schema.packages.name }).from(schema.packages).where(eq(schema.packages.photoId, id)),
    db.select({ key: schema.content.key }).from(schema.content).where(sql`${schema.content.value}::text ilike ${"%" + id + "%"}`),
  ]);
  return [...pk.map((p) => `package ${p.name}`), ...ct.map((c) => `site text “${c.key}”`)];
}

const bookingUpdate = z.object({
  status: z.enum(STATUSES),
  adminNotes: z.string().max(4000),
});

const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const packageBase = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{1,30}$/, "Lowercase letters, numbers and dashes, e.g. hubii"),
  name: z.string().trim().min(2).max(40),
  priceBirr: int(1, 10_000_000),
  sort: int(0, 100),
  isPick: z.boolean(),
  isActive: z.boolean(),
  cameras: int(1, 3),
  recordingMaxMin: int(10, 600),
  episodeMinMin: int(5, 600),
  episodeMaxMin: int(5, 600),
  gimbal: z.boolean(),
  gallery: z.boolean(),
  driveWithNames: z.boolean(),
  line: z.string().trim().min(2).max(120),
  glance: z.string().trim().min(2).max(80),
  filmLine: z.string().trim().min(2).max(90),
  photoId: z.union([z.uuid(), z.literal(""), z.null()]),
});
const packageForm = packageBase.refine((p) => p.episodeMinMin <= p.episodeMaxMin, { message: "The shortest episode can't be longer than the longest.", path: ["episodeMinMin"] });

async function savePackage(c: Context, id: string | null) {
  const parsed = packageForm.safeParse(await body(c));
  if (!parsed.success) return bad(c, firstIssue(parsed.error));
  const { photoId, ...p } = parsed.data;
  if (photoId && !(await db.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.id, photoId))).length) return bad(c, "That photo was deleted. Pick another.");
  const values = { ...p, photoId: photoId || null, updatedAt: sql`now()` };
  let savedId = id;
  try {
    const found = await db.transaction(async (tx) => {
      // Only one package carries "Most chosen".
      if (p.isPick) await tx.update(schema.packages).set({ isPick: false }).where(id ? ne(schema.packages.id, id) : sql`true`);
      if (id) return (await tx.update(schema.packages).set(values).where(eq(schema.packages.id, id)).returning({ id: schema.packages.id })).length > 0;
      savedId = (await tx.insert(schema.packages).values(values).returning({ id: schema.packages.id }))[0].id;
      return true;
    });
    if (!found) return bad(c, "That package no longer exists.", 404);
  } catch (e) {
    const code = String((e as { cause?: { code?: string } })?.cause?.code ?? (e as { code?: string }).code);
    if (code === "23505") return bad(c, "Another package already uses that web address (slug).", 409);
    if (code === "23503") return bad(c, "That photo was deleted. Pick another."); // deleted after the check above
    throw e;
  }
  refreshWebsite();
  return c.json({ id: savedId }, id ? 200 : 201, noStore);
}

export const adminRoutes = new Hono<AdminEnv>()
  .use("*", requireAdmin)

  /* ---------- bookings ---------- */

  .get("/summary", async (c) => {
    const today = todayInAddis();
    const confirmedAhead = and(eq(schema.bookings.status, "confirmed"), gte(schema.bookings.weddingDate, today));
    const [[{ n: newCount }], [{ n: upcomingCount }], [next]] = await Promise.all([
      // Flagged spam-trap bookings stay in the list but don't make the red count (a bot could inflate it).
      db.select({ n: count() }).from(schema.bookings).where(and(eq(schema.bookings.status, "new"), notLike(schema.bookings.adminNotes, `${SPAM_PREFIX}%`))),
      db.select({ n: count() }).from(schema.bookings).where(confirmedAhead),
      db.select({ day: schema.bookings.weddingDate }).from(schema.bookings).where(confirmedAhead).orderBy(asc(schema.bookings.weddingDate)).limit(1),
    ]);
    return c.json({ newCount, upcomingCount, nextWedding: next?.day ?? null, today }, 200, noStore);
  })

  .get("/bookings", async (c) => {
    const s = c.req.query("status");
    const status = STATUSES.find((x) => x === s);
    const rows = await db
      .select()
      .from(schema.bookings)
      .where(status ? eq(schema.bookings.status, status) : undefined)
      .orderBy(desc(schema.bookings.createdAt))
      .limit(300);
    return c.json({ bookings: rows }, 200, noStore);
  })

  .get("/bookings/:id", async (c) => {
    const id = UUID.safeParse(c.req.param("id"));
    if (!id.success) return bad(c, "Not found.", 404);
    const [b] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, id.data)).limit(1);
    return b ? c.json({ booking: b }, 200, noStore) : bad(c, "That booking no longer exists.", 404);
  })

  .patch("/bookings/:id", async (c) => {
    const id = UUID.safeParse(c.req.param("id"));
    if (!id.success) return bad(c, "Not found.", 404);
    const parsed = bookingUpdate.safeParse(await body(c));
    if (!parsed.success) return bad(c, firstIssue(parsed.error));
    const { status, adminNotes } = parsed.data;

    const result = await db.transaction(async (tx) => {
      const [b] = await tx.select().from(schema.bookings).where(eq(schema.bookings.id, id.data)).for("update");
      if (!b) return "missing";
      if (status === "confirmed" && b.status !== "confirmed" && b.weddingDate) {
        // One confirmation per day at a time, so two cannot both squeeze into the last place.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"day:" + b.weddingDate}))`);
        const [blocked] = await tx.select().from(schema.blockedDates).where(eq(schema.blockedDates.day, b.weddingDate));
        if (blocked) return "blocked";
        const [setting] = await tx.select().from(schema.content).where(eq(schema.content.key, "booking"));
        const cap = contentSchemas.booking.safeParse(setting?.value).data?.dailyCapacity ?? 1;
        const [{ n }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(schema.bookings)
          .where(and(eq(schema.bookings.weddingDate, b.weddingDate), eq(schema.bookings.status, "confirmed"), ne(schema.bookings.id, id.data)));
        if (n >= cap) return "full";
      }
      await tx.update(schema.bookings).set({ status, adminNotes, updatedAt: sql`now()` }).where(eq(schema.bookings.id, id.data));
      return "ok";
    });

    if (result === "missing") return bad(c, "That booking no longer exists.", 404);
    if (result === "blocked") return bad(c, "That day is blocked in the calendar. Unblock it first if you want to take this wedding.", 409);
    if (result === "full") return bad(c, "That day already has as many confirmed weddings as you take per day (see Site text › Booking settings).", 409);
    return c.json({ ok: true }, 200, noStore);
  })

  /* ---------- calendar ---------- */

  .get("/calendar", async (c) => {
    const today = todayInAddis();
    const month = c.req.query("month") ?? today.slice(0, 7); // no month: this month
    const m = Number(month.slice(5));
    if (!ISO_MONTH.test(month) || m < 1 || m > 12) return bad(c, "Use ?month=YYYY-MM");
    const [from, to] = monthRange(month);
    const [bookings, blocked] = await Promise.all([
      db
        .select({ id: schema.bookings.id, name: schema.bookings.name, status: schema.bookings.status, weddingDate: schema.bookings.weddingDate })
        .from(schema.bookings)
        .where(and(gte(schema.bookings.weddingDate, from), lte(schema.bookings.weddingDate, to), ne(schema.bookings.status, "cancelled")))
        .orderBy(asc(schema.bookings.createdAt)),
      db.select({ day: schema.blockedDates.day, reason: schema.blockedDates.reason }).from(schema.blockedDates).where(and(gte(schema.blockedDates.day, from), lte(schema.blockedDates.day, to))),
    ]);
    return c.json({ bookings, blocked, today }, 200, noStore);
  })

  .post("/blocked", async (c) => {
    const parsed = z.object({ day: z.string(), reason: z.string().default("") }).safeParse(await body(c));
    if (!parsed.success || !isRealDate(parsed.data.day)) return bad(c, "Pick a date.");
    const { day } = parsed.data;
    const reason = parsed.data.reason.trim().slice(0, 200);
    // The same lock as confirming a booking, so a day can't be blocked and confirmed at the same moment.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"day:" + day}))`);
      await tx.insert(schema.blockedDates).values({ day, reason }).onConflictDoUpdate({ target: schema.blockedDates.day, set: { reason } });
    });
    return c.json({ ok: true }, 200, noStore);
  })

  .delete("/blocked/:day", async (c) => {
    const day = c.req.param("day");
    if (!isRealDate(day)) return bad(c, "Pick a date.");
    await db.delete(schema.blockedDates).where(eq(schema.blockedDates.day, day));
    return c.json({ ok: true }, 200, noStore);
  })

  /* ---------- packages ---------- */

  .get("/packages", async (c) => {
    const rows = await db.select().from(schema.packages).orderBy(asc(schema.packages.sort), asc(schema.packages.name));
    return c.json({ packages: rows.map((p) => ({ ...p, includes: bookingLine(p) })) }, 200, noStore);
  })

  .get("/packages/:id", async (c) => {
    const id = UUID.safeParse(c.req.param("id"));
    if (!id.success) return bad(c, "Not found.", 404);
    const [p] = await db.select().from(schema.packages).where(eq(schema.packages.id, id.data)).limit(1);
    return p ? c.json({ package: p }, 200, noStore) : bad(c, "That package no longer exists.", 404);
  })

  .post("/packages", (c) => savePackage(c, null))

  .put("/packages/:id", async (c) => {
    const id = UUID.safeParse(c.req.param("id"));
    if (!id.success) return bad(c, "Not found.", 404);
    return savePackage(c, id.data);
  })

  /* ---------- photos ---------- */

  .get("/photos", async (c) => {
    const rows = await db.select().from(schema.media).orderBy(desc(schema.media.createdAt));
    const photos = rows.map((m) => ({ id: m.id, thumb: thumbOf(m), alt: m.alt, name: m.originalName ?? m.key, width: m.width, height: m.height, createdAt: m.createdAt }));
    return c.json({ photos }, 200, noStore);
  })

  .post(
    "/photos",
    // the app-wide 64 KB limit is skipped for this route (see app.ts); this one allows a photo
    bodyLimit({ maxSize: MAX_UPLOAD_BYTES + 64 * 1024, onError: (c) => c.json({ message: "Photos must be 15 MB or smaller." }, 413, noStore) }),
    async (c) => {
      const fd = await c.req.formData().catch(() => null);
      const file = fd?.get("file");
      if (!(file instanceof File)) return bad(c, "No photo received.");
      if (file.size > MAX_UPLOAD_BYTES) return bad(c, "Photos must be 15 MB or smaller.", 413);
      try {
        const stored = await saveImage(Buffer.from(await file.arrayBuffer()));
        const name = file.name.slice(0, 200);
        const alt = name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim().slice(0, 200);
        const [row] = await db.insert(schema.media).values({ ...stored, originalName: name, alt }).returning({ id: schema.media.id });
        return c.json({ id: row.id }, 201, noStore);
      } catch (e) {
        if (e instanceof ImageError) return bad(c, e.message);
        throw e;
      }
    },
  )

  .patch("/photos/:id", async (c) => {
    const id = UUID.safeParse(c.req.param("id"));
    if (!id.success) return bad(c, "Unknown photo.", 404);
    const parsed = z.object({ alt: z.string() }).safeParse(await body(c));
    if (!parsed.success) return bad(c, "Write a description.");
    const done = await db.update(schema.media).set({ alt: parsed.data.alt.trim().slice(0, 200) }).where(eq(schema.media.id, id.data)).returning({ id: schema.media.id });
    if (!done.length) return bad(c, "That photo no longer exists.", 404);
    refreshWebsite();
    return c.json({ ok: true }, 200, noStore);
  })

  .delete("/photos/:id", async (c) => {
    const id = UUID.safeParse(c.req.param("id"));
    if (!id.success) return bad(c, "Unknown photo.");
    const uses = await photoUses(id.data);
    if (uses.length) return bad(c, `Still used in ${uses.join(", ")}. Choose another photo there first.`, 409);
    const [row] = await db.delete(schema.media).where(eq(schema.media.id, id.data)).returning({ variants: schema.media.variants });
    if (!row) return bad(c, "That photo no longer exists.", 404);
    // The row is gone either way; a file left behind in the bucket is only wasted space.
    await deleteImage(row.variants).catch((err) => log.error("photo files not deleted", { err }));
    return c.json({ ok: true }, 200, noStore);
  })

  /* ---------- site text ---------- */

  .get("/content/:key", async (c) => {
    const key = c.req.param("key");
    if (!contentKeys.includes(key as ContentKey)) return bad(c, "Unknown section.", 404);
    const k = key as ContentKey;
    const [row] = await db.select().from(schema.content).where(eq(schema.content.key, k)).limit(1);
    const parsed = contentSchemas[k].safeParse(row?.value);
    const value = parsed.success ? parsed.data : defaultContent(() => null)[k];
    const usesTokens = JSON.stringify(value).includes("{") || ["how", "keep", "faq", "packagesSection"].includes(k);
    return c.json({ value, tokens: usesTokens ? TEXT_TOKENS : null }, 200, noStore);
  })

  .put("/content/:key", async (c) => {
    const key = c.req.param("key");
    if (!contentKeys.includes(key as ContentKey)) return bad(c, "Unknown section.", 404);
    const k = key as ContentKey;
    const raw = (await body(c)) as { value?: unknown } | null;
    const parsed = contentSchemas[k].safeParse(raw?.value);
    if (!parsed.success) return bad(c, firstIssue(parsed.error));
    // Photos chosen in the form must exist.
    const ids = [...new Set((JSON.stringify(parsed.data).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? []).map((i) => i.toLowerCase()))];
    if (ids.length) {
      const found = await db.select({ id: schema.media.id }).from(schema.media).where(sql`${schema.media.id} in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})`);
      if (found.length !== ids.length) return bad(c, "One of the chosen photos was deleted. Pick another.");
    }
    await db
      .insert(schema.content)
      .values({ key: k, value: parsed.data })
      .onConflictDoUpdate({ target: schema.content.key, set: { value: parsed.data, updatedAt: sql`now()` } });
    refreshWebsite();
    return c.json({ ok: true }, 200, noStore);
  });
