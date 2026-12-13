/* Photo storage in an S3-compatible bucket (AletCloud object storage in production, RustFS
   locally). Uploads are decoded, turned upright, stripped of metadata (camera details, GPS) and
   saved as WebP at a few widths; the website shows them straight from the bucket's public URL. */
import { randomBytes } from "node:crypto";
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { env } from "../env";

export const WIDTHS = [480, 960, 1600, 2400] as const;
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ACCEPTED = new Set(["jpeg", "png", "webp", "heif"]); // heif covers AVIF; SVG is refused on purpose

export type StoredImage = {
  key: string;
  width: number;
  height: number;
  variants: { width: number; height: number; key: string; bytes: number }[];
};

export class ImageError extends Error {}

export const s3 = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
});

/** Keys look like "m/3f9a…/960.webp" (random, never reused, so they may be cached forever). */
const KEY_RE = /^m\/[a-f0-9]{24}\/[1-9]\d{0,3}\.webp$/;
export const isValidKey = (key: string) => KEY_RE.test(key);

/** Where a stored variant can be fetched from. */
export const mediaUrl = (key: string) => `${env.S3_PUBLIC_URL}/${key}`;

export async function saveImage(input: Buffer): Promise<StoredImage> {
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new ImageError("Photos must be 15 MB or smaller.");
  const meta = await sharp(input, { limitInputPixels: 60_000_000 })
    .metadata()
    .catch(() => {
      throw new ImageError("That file is not a photo we can read.");
    });
  if (!meta.format || !ACCEPTED.has(meta.format)) throw new ImageError("Use a JPEG, PNG, WebP or AVIF photo.");

  const base = sharp(input, { limitInputPixels: 60_000_000 }).rotate(); // apply EXIF orientation
  // metadata() describes the file as stored; EXIF orientations 5–8 mean it is turned sideways.
  const swap = (meta.orientation ?? 1) >= 5;
  const w = (swap ? meta.height : meta.width) ?? 0;
  const h = (swap ? meta.width : meta.height) ?? 0;
  if (!w || !h) throw new ImageError("That file is not a photo we can read.");

  const folder = `m/${randomBytes(12).toString("hex")}`;
  // The standard widths below the photo's own width, plus the photo itself (capped at 2400).
  const own = Math.min(w, WIDTHS[WIDTHS.length - 1]);
  const widths = [...WIDTHS.filter((x) => x < own), own];
  const variants: StoredImage["variants"] = [];
  try {
    for (const width of widths) {
      const { data, info } = await base
        .clone()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 78, effort: 5 })
        .toBuffer({ resolveWithObject: true });
      const key = `${folder}/${info.width}.webp`;
      await s3.send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
          Body: data,
          ContentType: "image/webp",
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      variants.push({ width: info.width, height: info.height, key, bytes: info.size });
    }
  } catch (e) {
    await deleteKeys(variants.map((v) => v.key)).catch(() => undefined);
    throw e;
  }
  return { key: folder, width: w, height: h, variants };
}

async function deleteKeys(keys: string[]) {
  if (!keys.length) return;
  await s3.send(new DeleteObjectsCommand({ Bucket: env.S3_BUCKET, Delete: { Objects: keys.map((Key) => ({ Key })) } }));
}

/** Removes every stored size of one photo from the bucket. */
export async function deleteImage(variants: { key: string }[]): Promise<void> {
  await deleteKeys(variants.map((v) => v.key).filter(isValidKey));
}
