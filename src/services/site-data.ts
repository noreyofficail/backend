import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "../db";
import { contentKeys, contentSchemas, defaultContent, type AllContent } from "../lib/content";
import { log } from "../lib/logger";
import type { PackageFacts } from "../lib/packages";
import { mediaUrl } from "./storage";

/* The shapes below are the website's contract (noreyweb src/lib/site-data.ts keeps the same types). */
export type Photo = { src: string; srcSet: string; width: number; height: number; alt: string };
export type SitePackage = PackageFacts & { id: string; line: string; glance: string; filmLine: string; photo: Photo | null };
export type SiteData = { content: AllContent; packages: SitePackage[]; photos: Record<string, Photo> };

const toPhoto = (m: typeof schema.media.$inferSelect): Photo => {
  const vs = [...m.variants].sort((a, b) => a.width - b.width);
  const mid = vs.find((v) => v.width >= 960) ?? vs[vs.length - 1];
  return {
    src: mediaUrl(mid.key),
    srcSet: vs.map((v) => `${mediaUrl(v.key)} ${v.width}w`).join(", "),
    width: m.width,
    height: m.height,
    alt: m.alt,
  };
};

/** Every media id mentioned anywhere in the site text. */
const photoIds = (value: unknown, out: Set<string>) => {
  if (Array.isArray(value)) value.forEach((v) => photoIds(v, out));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      if ((k === "photo" || k === "photos") && v) (Array.isArray(v) ? v : [v]).forEach((id) => typeof id === "string" && out.add(id));
      else photoIds(v, out);
    }
};

/** Everything the public pages show. The website keeps it in its own cache. */
export async function getSiteData(): Promise<SiteData> {
  const [rows, pkgs] = await Promise.all([
    db.select().from(schema.content),
    db.select().from(schema.packages).where(eq(schema.packages.isActive, true)).orderBy(asc(schema.packages.sort), asc(schema.packages.name)),
  ]);

  // Each section is checked again on the way out; a damaged section falls back to the design's words.
  const fallback = defaultContent(() => null);
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const content = {} as Record<string, unknown>;
  for (const key of contentKeys) {
    const parsed = contentSchemas[key].safeParse(stored.get(key));
    if (!parsed.success && stored.has(key)) log.error(`site text "${key}" failed validation; using default`, { issues: parsed.error.issues });
    content[key] = parsed.success ? parsed.data : fallback[key];
  }

  const ids = new Set<string>();
  photoIds(content, ids);
  pkgs.forEach((p) => p.photoId && ids.add(p.photoId));
  const media = ids.size ? await db.select().from(schema.media).where(inArray(schema.media.id, [...ids])) : [];
  const photos: Record<string, Photo> = Object.fromEntries(media.map((m) => [m.id, toPhoto(m)]));

  return {
    content: content as AllContent,
    photos,
    packages: pkgs.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      priceBirr: p.priceBirr,
      sort: p.sort,
      isPick: p.isPick,
      cameras: p.cameras,
      recordingMaxMin: p.recordingMaxMin,
      episodeMinMin: p.episodeMinMin,
      episodeMaxMin: p.episodeMaxMin,
      gimbal: p.gimbal,
      gallery: p.gallery,
      driveWithNames: p.driveWithNames,
      line: p.line,
      glance: p.glance,
      filmLine: p.filmLine,
      photo: p.photoId ? (photos[p.photoId] ?? null) : null,
    })),
  };
}
