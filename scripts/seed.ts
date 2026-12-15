/* Fills an empty database with the approved design: photos, packages and site text.
   Safe to run again: it only adds what is missing and never overwrites later edits.
   Photos are read from SEED_STOCK_DIR (default seed/stock, shipped in the image) and stored in the bucket.
     npm run db:seed                 (development)
     node dist/scripts/seed.js       (production container; SEED_ON_START=true runs it on start) */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { count, eq } from "drizzle-orm";
import { db, schema, sql } from "../src/db";
import { contentKeys, contentSchemas, defaultContent } from "../src/lib/content";
import { hashPassword, MAX_PASSWORD, MIN_PASSWORD } from "../src/lib/auth";
import { saveImage } from "../src/services/storage";
import { OWN_PHOTOS, PACKAGE_PHOTOS } from "./photo-list";

// Works from source (scripts/) and from the bundle (dist/scripts/): seed/ sits next to package.json.
const stockDir = path.resolve(
  process.env.SEED_STOCK_DIR || fileURLToPath(new URL(import.meta.url.includes("/dist/") ? "../../seed/stock" : "../seed/stock", import.meta.url)),
);

// The photos the seed stores, with their alt text (photo-list.ts).
const ALT = OWN_PHOTOS;

const PACKAGES = [
  {
    slug: "gubala", name: "Gubala", priceBirr: 20000, sort: 1, isPick: false,
    cameras: 1, recordingMaxMin: 45, episodeMinMin: 20, episodeMaxMin: 30, gimbal: false, gallery: false, driveWithNames: false,
    line: "Simple and intimate. One camera, both voices.",
    glance: "Everything it takes. Nothing it does not.",
    filmLine: "One camera. Both voices. Nothing missed.",
    photo: PACKAGE_PHOTOS.gubala,
  },
  {
    slug: "hubii", name: "Hubi", priceBirr: 42000, sort: 2, isPick: true,
    cameras: 2, recordingMaxMin: 90, episodeMinMin: 60, episodeMaxMin: 60, gimbal: false, gallery: true, driveWithNames: false,
    line: "The full story, from two angles.",
    glance: "More time. More angles. More stories.",
    filmLine: "Two angles. Every reaction.",
    photo: PACKAGE_PHOTOS.hubii,
  },
  {
    slug: "labata", name: "Labata", priceBirr: 60000, sort: 3, isPick: false,
    cameras: 3, recordingMaxMin: 120, episodeMinMin: 90, episodeMaxMin: 120, gimbal: true, gallery: true, driveWithNames: true,
    line: "A complete production, with a personalized intro and outro and your guests' names.",
    glance: "Our biggest production.",
    filmLine: "Three cameras. Moving shots. Your names on it.",
    photo: PACKAGE_PHOTOS.labata,
  },
];

/** "Photographer · source page" for each file, read from the design's CREDITS.md. */
async function readCredits(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const md = await readFile(path.join(stockDir, "CREDITS.md"), "utf8").catch(() => "");
  for (const line of md.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length > 4 && /\.jpg$/.test(cells[1])) out[cells[1]] = `${cells[3]} · ${cells[2]} (${cells[4]})`;
  }
  return out;
}

/**
 * The first admin account, from SEED_ADMIN_EMAIL + SEED_ADMIN_PASSWORD, only while there is none
 * (later runs never touch an existing account or its password).
 */
async function seedAdmin() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "";
  if (!email || !password) return;
  const [{ n }] = await db.select({ n: count() }).from(schema.adminUsers);
  if (n > 0) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("SEED_ADMIN_EMAIL is not an email address");
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) throw new Error(`SEED_ADMIN_PASSWORD must be ${MIN_PASSWORD} to ${MAX_PASSWORD} characters`);
  await db.insert(schema.adminUsers).values({ email, passwordHash: await hashPassword(password) });
  console.log("admin", email);
}

async function main() {
  try {
    const credits = await readCredits();
    const ids: Record<string, string> = {};

    for (const [file, alt] of Object.entries(ALT)) {
      const [existing] = await db.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.originalName, file)).limit(1);
      if (existing) {
        ids[file] = existing.id;
        continue;
      }
      const stored = await saveImage(await readFile(path.join(stockDir, file)));
      const [row] = await db
        .insert(schema.media)
        .values({ ...stored, originalName: file, alt, credit: credits[file] ?? null })
        .returning({ id: schema.media.id });
      ids[file] = row.id;
      console.log("photo", file, `${stored.width}×${stored.height}`, stored.variants.map((v) => v.width).join("/"));
    }

    for (const { photo, ...p } of PACKAGES) {
      const res = await db.insert(schema.packages).values({ ...p, photoId: ids[photo] }).onConflictDoNothing({ target: schema.packages.slug }).returning({ slug: schema.packages.slug });
      if (res.length) console.log("package", p.name);
    }

    const pic = (file: string) => {
      if (!ids[file]) throw new Error(`Seed photo missing: ${file}`);
      return ids[file];
    };
    const defaults = defaultContent(pic);
    for (const key of contentKeys) {
      const value = contentSchemas[key].parse(defaults[key]); // the seed must pass the same checks as an admin edit
      const res = await db.insert(schema.content).values({ key, value }).onConflictDoNothing().returning({ key: schema.content.key });
      if (res.length) console.log("text", key);
    }
    await seedAdmin();
    console.log("seed done");
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
