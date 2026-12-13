import "./config/load-dotenv";
import { z } from "zod";
import { applyS3Aliases } from "./config/s3-aliases";

/**
 * Environment, validated once at start-up. A missing or malformed variable stops the process
 * with a readable message instead of failing later in a confusing way.
 */
const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const origin = z.url().transform((v) => v.replace(/\/+$/, ""));
/** An origin that may be left empty (the feature that needs it stays off). */
const optionalOrigin = z.preprocess((v) => (v === "" ? undefined : v), origin.optional());
const optionalUrl = z.preprocess((v) => (v === "" ? undefined : v), z.url().optional());

const bool = (fallback: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(fallback)
    .transform((v) => v === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4200),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  /** The public website: the only browser origin allowed to call the API (CORS) and to send bookings. */
  WEB_URL: origin,

  DATABASE_URL: z.url(),
  DATABASE_SSL: z.enum(["disable", "require", "prefer"]).default("disable"),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: bool("true"),
  /** Public address of the bucket's objects, e.g. https://s3.aletcloud.com/norey-media */
  S3_PUBLIC_URL: origin,

  /**
   * Shared with the website. The website's server forwards visitors' booking requests with
   * `Authorization: Bearer <this>` and the visitor's address in `X-Visitor-IP`; only then is that
   * address trusted for rate limits.
   */
  WEB_PROXY_SECRET: z.string().min(24, "must be at least 24 characters"),
  /**
   * Proxies in front of the API that append to X-Forwarded-For (AletCloud's router). For requests
   * not sent by the website, the client address is read that many entries from the right.
   */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),

  /**
   * The staff admin: the only browser origin allowed to sign in and change anything. Leave empty
   * to keep every admin endpoint closed.
   */
  ADMIN_URL: optionalOrigin,
  /** The website's refresh endpoint (POST, Bearer REVALIDATE_SECRET), called after admin changes. */
  WEB_REVALIDATE_URL: optionalUrl,
  REVALIDATE_SECRET: optional,
  /** First deploy: creates this admin account when there is none (SEED_ON_START=true). */
  SEED_ADMIN_EMAIL: optional,
  SEED_ADMIN_PASSWORD: optional,

  /** Booking alerts by email. Leave SMTP_HOST or BOOKING_ALERT_TO empty to switch email off. */
  SMTP_HOST: optional,
  SMTP_PORT: optional,
  SMTP_USER: optional,
  SMTP_PASS: optional,
  MAIL_FROM: optional,
  BOOKING_ALERT_TO: optional,
  /** Booking alerts by Telegram. Leave empty to switch Telegram off. */
  TELEGRAM_BOT_TOKEN: optional,
  TELEGRAM_CHAT_ID: optional,
});

export type Env = z.infer<typeof schema>;

function load(): Env {
  applyS3Aliases();
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`);
    console.error(`Invalid environment variables:\n${issues.join("\n")}`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = load();
