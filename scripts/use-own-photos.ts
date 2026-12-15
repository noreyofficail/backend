/* Puts Norey's own photos (photo-list.ts) on a site that still shows the stock stand-ins. Runs on every
   start (docker-entrypoint.sh) but does its work once: when any own photo is already in the photo library
   (they are all stored together, in one transaction) it stops at once, so a later choice in the admin,
   such as deleting one of them, is never undone.
     npm run db:own-photos                    (development)
     node dist/scripts/use-own-photos.js      (production container)
   The first time it:
     1. stores each own photo in the bucket and the library (like an upload in the admin);
     2. in the site text, swaps every photo that is a stock stand-in for the photo the design gives that
        place now (content.ts), with its face position; photos chosen in the admin, and places set to
        no photo, stay;
     3. adds the sections new in this version (Our story, For couples & guests) when they have no row;
     4. gives each package its own photo when it has a stand-in.
   Steps 1 (the library rows) to 4 run in one transaction: if anything fails, nothing changes and the next
   start tries again. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema, sql as client } from "../src/db";
import { contentKeys, contentSchemas, defaultContent } from "../src/lib/content";
import { saveImage } from "../src/services/storage";
import { OWN_PHOTOS, PACKAGE_PHOTOS, STOCK_PHOTOS } from "./photo-list";

const stockDir = path.resolve(
  process.env.SEED_STOCK_DIR || fileURLToPath(new URL(import.meta.url.includes("/dist/") ? "../../seed/stock" : "../seed/stock", import.meta.url)),
);

type Json = null | string | number | boolean | Json[] | { [k: string]: Json };

/**
 * `stored` with every photo that is a stand-in replaced by the one in `design` at the same place
 * (for lists longer than the design's, the design's items are used in turn). A replaced photo brings the
 * design's face position with it.
 */
export function swapPhotos(stored: Json, design: Json, isStandIn: (id: Json) => boolean): Json {
  if (Array.isArray(stored)) {
    const d = Array.isArray(design) && design.length ? design : null;
    return stored.map((x, i) => (d ? swapPhotos(x, d[i % d.length], isStandIn) : x));
  }
  if (!stored || typeof stored !== "object" || !design || typeof design !== "object" || Array.isArray(design)) return stored;
  const out: { [k: string]: Json } = { ...stored };
  for (const [k, v] of Object.entries(stored)) {
    const dv = design[k];
    if (k === "focus") continue; // set with its photo, below
    if (k === "photo") {
      if (isStandIn(v) && typeof dv === "string") {
        out.photo = dv;
        if (typeof design.focus === "string" && "focus" in stored) out.focus = design.focus;
      }
    } else if (k === "photos" && Array.isArray(v) && Array.isArray(dv) && dv.length) {
      out.photos = v.map((id, i) => (isStandIn(id) && typeof dv[i % dv.length] === "string" ? dv[i % dv.length] : id));
    } else if (dv !== undefined) out[k] = swapPhotos(v, dv, isStandIn);
  }
  return out;
}

/** A photo id is a stand-in when it is one of the stock photos' library ids; an empty place (no photo
    chosen in the admin) is not, and stays empty. */
export const standInOf = (standIns: ReadonlySet<string>) => (id: Json) => typeof id === "string" && standIns.has(id);

async function main() {
  try {
    const own = Object.keys(OWN_PHOTOS);
    const have = await db.select({ id: schema.media.id, name: schema.media.originalName }).from(schema.media).where(inArray(schema.media.originalName, own));
    if (have.length) {
      console.log("own photos: already in, nothing to do");
      return;
    }

    // 1. the files, before the transaction (a bucket upload can't be rolled back; an unused one is harmless)
    const uploads: (typeof schema.media.$inferInsert)[] = [];
    for (const file of own) {
      const stored = await saveImage(await readFile(path.join(stockDir, file)));
      uploads.push({ ...stored, originalName: file, alt: OWN_PHOTOS[file] });
    }

    const ids: Record<string, string> = {};
    await db.transaction(async (tx) => {
      for (const row of uploads) {
        const [m] = await tx.insert(schema.media).values(row).returning({ id: schema.media.id });
        ids[row.originalName as string] = m.id;
        console.log("own photos: stored", row.originalName);
      }

      const stock = await tx.select({ id: schema.media.id }).from(schema.media).where(inArray(schema.media.originalName, STOCK_PHOTOS));
      const standIns = new Set(stock.map((m) => m.id));
      const isStandIn = standInOf(standIns);

      // 2 and 3. the site text
      const design = defaultContent((file) => ids[file] ?? null);
      const rows = new Map((await tx.select().from(schema.content)).map((r) => [r.key, r.value as Json]));
      for (const key of contentKeys) {
        const stored = rows.get(key);
        if (stored === undefined) {
          if (key !== "story" && key !== "audiences") continue; // a missing older section shows the design anyway
          const value = contentSchemas[key].parse(design[key]);
          await tx.insert(schema.content).values({ key, value }).onConflictDoNothing();
          console.log("own photos: added section", key);
          continue;
        }
        const next = swapPhotos(stored, design[key] as Json, isStandIn);
        if (JSON.stringify(next) === JSON.stringify(stored)) continue;
        const checked = contentSchemas[key].safeParse(next);
        if (!checked.success) {
          console.log(`own photos: left "${key}" as it is (it does not pass its checks)`);
          continue;
        }
        await tx.update(schema.content).set({ value: checked.data, updatedAt: sql`now()` }).where(eq(schema.content.key, key));
        console.log("own photos: photos changed in", key);
      }

      // 4. the packages
      for (const [slug, file] of Object.entries(PACKAGE_PHOTOS)) {
        if (!standIns.size) break;
        const done = await tx
          .update(schema.packages)
          .set({ photoId: ids[file], updatedAt: sql`now()` })
          .where(and(eq(schema.packages.slug, slug), inArray(schema.packages.photoId, [...standIns])))
          .returning({ slug: schema.packages.slug });
        if (done.length) console.log("own photos: package", slug);
      }
    });
    console.log("own photos: done");
  } finally {
    await client.end();
  }
}

// Only when run as a script (the tests import swapPhotos).
if (process.argv[1] && /use-own-photos\.(ts|js)$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error("own photos: failed", e);
    process.exit(1);
  });
}
