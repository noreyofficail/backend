import { CreateBucketCommand, HeadBucketCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "../app";
import { SPAM_NOTE } from "../services/bookings";
import { db, schema, sql } from "../db";
import { hashPassword } from "../lib/auth";
import { drainBackground } from "../lib/background";
import { addMonths, todayInAddis } from "../lib/dates";
import { s3 } from "../services/storage";

const app = createApp();
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test bodies are checked by the assertions
const body = async (r: Response): Promise<any> => r.json();
const ADMIN = "http://127.0.0.1:3400";
const EMAIL = "yeron@example.com";
const PASSWORD = "a-long-test-password";
const day = addMonths(todayInAddis(), 3);
let ipN = 0;

/** A request from the admin's pages: its Origin, a JSON body, and the session cookie if given. */
const call = (path: string, init: { method?: string; json?: unknown; cookie?: string; origin?: string | null; ip?: string } = {}) => {
  const headers: Record<string, string> = { "X-Forwarded-For": init.ip ?? `10.9.0.${++ipN}` };
  if (init.origin !== null) headers.Origin = init.origin ?? ADMIN;
  if (init.cookie) headers.Cookie = init.cookie;
  if (init.json !== undefined) headers["Content-Type"] = "application/json";
  return app.request(path, { method: init.method ?? "GET", headers, body: init.json === undefined ? undefined : JSON.stringify(init.json) });
};
const cookieFrom = (r: Response) => (r.headers.get("set-cookie") ?? "").split(";")[0];
const signIn = async () => {
  const r = await call("/v1/auth/login", { method: "POST", json: { email: EMAIL, password: PASSWORD } });
  expect(r.status).toBe(200);
  return cookieFrom(r);
};

let cookie = "";

beforeAll(async () => {
  await db.insert(schema.adminUsers).values({ email: EMAIL, passwordHash: await hashPassword(PASSWORD) });
  await s3.send(new HeadBucketCommand({ Bucket: "norey-test" })).catch(() => s3.send(new CreateBucketCommand({ Bucket: "norey-test" })));
  cookie = await signIn();
});

// Each test file sets up its own data; leave nothing behind for the others.
afterAll(async () => {
  await drainBackground(5000);
  await sql`truncate bookings, blocked_dates, packages, media, content, sessions, admin_users, rate_limits restart identity cascade`;
  await sql.end();
});

describe("sign-in", () => {
  test("only from the admin's pages, and only with the right password", async () => {
    expect((await call("/v1/auth/login", { method: "POST", json: { email: EMAIL, password: PASSWORD }, origin: "https://evil.app.aletcloud.com" })).status).toBe(403);
    expect((await call("/v1/auth/login", { method: "POST", json: { email: EMAIL, password: "wrong-password-xx" } })).status).toBe(401);
    expect((await call("/v1/auth/login", { method: "POST", json: { email: "nobody@example.com", password: PASSWORD } })).status).toBe(401);
    const r = await call("/v1/auth/login", { method: "POST", json: { email: " YERON@example.com ", password: PASSWORD } });
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toMatch(/norey_admin=.+HttpOnly.*SameSite=Lax/i);
  });

  test("the session cookie identifies the admin; without it, 401", async () => {
    expect(await body(await call("/v1/auth/me", { cookie }))).toEqual({ email: EMAIL });
    expect((await call("/v1/auth/me")).status).toBe(401);
    expect((await call("/v1/admin/bookings")).status).toBe(401);
    expect((await call("/v1/auth/me", { cookie: "norey_admin=made-up-token" })).status).toBe(401);
  });

  test("ten tries per 15 minutes from one connection", async () => {
    const ip = "196.190.7.7";
    for (let i = 0; i < 10; i++) expect((await call("/v1/auth/login", { method: "POST", json: { email: EMAIL, password: "wrong-password-xx" }, ip })).status).toBe(401);
    expect((await call("/v1/auth/login", { method: "POST", json: { email: EMAIL, password: PASSWORD }, ip })).status).toBe(429);
  });

  test("changes need the admin's Origin as well as the cookie", async () => {
    const r = await call("/v1/admin/blocked", { method: "POST", json: { day, reason: "x" }, cookie, origin: "https://other-tenant.app.aletcloud.com" });
    expect(r.status).toBe(403);
    expect((await call("/v1/admin/blocked", { method: "POST", json: { day, reason: "x" }, cookie, origin: null })).status).toBe(403);
  });

  test("CORS: the admin may send cookies; other sites get no CORS headers", async () => {
    const ok = await app.request("/v1/admin/bookings", { method: "OPTIONS", headers: { Origin: ADMIN, "Access-Control-Request-Method": "PATCH" } });
    expect(ok.headers.get("access-control-allow-origin")).toBe(ADMIN);
    expect(ok.headers.get("access-control-allow-credentials")).toBe("true");
    const evil = await app.request("/v1/admin/bookings", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "PATCH" } });
    expect(evil.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("the public website's pages can't read admin data, even with the cookie", async () => {
    const web = "http://127.0.0.1:3300";
    const r = await call("/v1/admin/bookings", { cookie, origin: web });
    expect(r.status).toBe(403);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    expect((await call("/v1/auth/me", { cookie, origin: web })).status).toBe(403);
    const pre = await app.request("/v1/admin/bookings", { method: "OPTIONS", headers: { Origin: web, "Access-Control-Request-Method": "GET" } });
    expect(pre.headers.get("access-control-allow-origin")).toBeNull();
    // the website itself still gets the public routes, without cookies
    const site = await app.request("/v1/site", { headers: { Origin: web } });
    expect(site.headers.get("access-control-allow-origin")).toBe(web);
    expect(site.headers.get("access-control-allow-credentials")).toBeNull();
    // a page load (no Origin) still works
    expect((await call("/v1/auth/me", { cookie, origin: null })).status).toBe(200);
  });

  test("sign-out needs the admin's Origin", async () => {
    expect((await call("/v1/auth/logout", { method: "POST", cookie, origin: null })).status).toBe(403);
    expect((await call("/v1/auth/me", { cookie })).status).toBe(200);
  });

  test("a password longer than 200 characters is simply wrong", async () => {
    const r = await call("/v1/auth/login", { method: "POST", json: { email: EMAIL, password: PASSWORD + "x".repeat(200) } });
    expect(r.status).toBe(401);
  });
});

describe("bookings and calendar", () => {
  const book = async (name: string) => {
    const [b] = await db
      .insert(schema.bookings)
      .values({ ref: `NR-T${++ipN}`, weddingDate: day, venue: "", city: "Addis Ababa", whoSitsDown: "", role: "couple", name, phone: "+251911234567" })
      .returning();
    return b;
  };

  test("list, read and confirm; one confirmed wedding per day by default", async () => {
    const a = await book("Hanna");
    const b = await book("Selam");
    const list = await body(await call("/v1/admin/bookings?status=new", { cookie }));
    expect(list.bookings.map((x: { name: string }) => x.name)).toEqual(expect.arrayContaining(["Hanna", "Selam"]));
    expect((await body(await call(`/v1/admin/bookings/${a.id}`, { cookie }))).booking.name).toBe("Hanna");

    expect((await call(`/v1/admin/bookings/${a.id}`, { method: "PATCH", json: { status: "confirmed", adminNotes: "deposit paid" }, cookie })).status).toBe(200);
    const full = await call(`/v1/admin/bookings/${b.id}`, { method: "PATCH", json: { status: "confirmed", adminNotes: "" }, cookie });
    expect(full.status).toBe(409);
    expect((await body(full)).message).toMatch(/as many confirmed weddings/);

    // a flagged spam-trap booking is listed but not counted in the red badge
    const spam = await book("Bot");
    await db.update(schema.bookings).set({ adminNotes: SPAM_NOTE }).where(eq(schema.bookings.id, spam.id));
    const summary = await body(await call("/v1/admin/summary", { cookie }));
    expect(summary).toMatchObject({ newCount: 1, upcomingCount: 1, nextWedding: day });
    const [saved] = await db.select().from(schema.bookings).where(eq(schema.bookings.id, a.id));
    expect(saved).toMatchObject({ status: "confirmed", adminNotes: "deposit paid" });
  });

  test("a blocked day can't be confirmed; blocking and unblocking show in the month", async () => {
    const other = addMonths(day, 1);
    const [c] = await db
      .insert(schema.bookings)
      .values({ ref: "NR-BLK", weddingDate: other, venue: "", city: "", whoSitsDown: "", role: "planner", name: "Abel", phone: "0911" })
      .returning();
    expect((await call("/v1/admin/blocked", { method: "POST", json: { day: other, reason: "family wedding" }, cookie })).status).toBe(200);
    expect((await call(`/v1/admin/bookings/${c.id}`, { method: "PATCH", json: { status: "confirmed", adminNotes: "" }, cookie })).status).toBe(409);

    const month = await body(await call(`/v1/admin/calendar?month=${other.slice(0, 7)}`, { cookie }));
    expect(month.blocked).toEqual([{ day: other, reason: "family wedding" }]);
    expect(month.bookings.map((x: { name: string }) => x.name)).toContain("Abel");
    // the public calendar shows it as unavailable too
    expect((await body(await app.request(`/v1/availability?month=${other.slice(0, 7)}`))).unavailable).toContain(other);

    expect((await call(`/v1/admin/blocked/${other}`, { method: "DELETE", cookie })).status).toBe(200);
    // a long reason is cut to 200 characters, not refused
    expect((await call("/v1/admin/blocked", { method: "POST", json: { day: other, reason: "r".repeat(300) }, cookie })).status).toBe(200);
    const [row] = await db.select().from(schema.blockedDates).where(eq(schema.blockedDates.day, other));
    expect(row.reason).toHaveLength(200);
    expect((await call(`/v1/admin/blocked/${other}`, { method: "DELETE", cookie })).status).toBe(200);
    expect((await call(`/v1/admin/bookings/${c.id}`, { method: "PATCH", json: { status: "confirmed", adminNotes: "" }, cookie })).status).toBe(200);
  });

  test("bad input is refused", async () => {
    expect((await call("/v1/admin/calendar?month=2027-13", { cookie })).status).toBe(400);
    const thisMonth = await call("/v1/admin/calendar", { cookie }); // no month: this month
    expect(thisMonth.status).toBe(200);
    expect((await body(thisMonth)).today).toBe(todayInAddis());
    expect((await call("/v1/admin/blocked", { method: "POST", json: { day: "2027-02-30" }, cookie })).status).toBe(400);
    expect((await call("/v1/admin/bookings/not-a-uuid", { cookie })).status).toBe(404);
    const [any] = await db.select().from(schema.bookings).limit(1);
    expect((await call(`/v1/admin/bookings/${any.id}`, { method: "PATCH", json: { status: "maybe", adminNotes: "" }, cookie })).status).toBe(400);
  });
});

describe("packages, photos and site text", () => {
  const pkg = (over: Record<string, unknown> = {}) => ({
    slug: "adm-gold", name: "Gold", priceBirr: 50000, sort: 5, isPick: false, isActive: true, cameras: 2, recordingMaxMin: 90, episodeMinMin: 30,
    episodeMaxMin: 45, gimbal: true, gallery: true, driveWithNames: false, line: "A line", glance: "Glance", filmLine: "Film line", photoId: null, ...over,
  });
  let photoId = "";

  test("create, refuse a duplicate web address, keep one 'Most chosen'", async () => {
    const a = await call("/v1/admin/packages", { method: "POST", json: pkg({ isPick: true }), cookie });
    expect(a.status).toBe(201);
    const { id } = await body(a);
    expect((await call("/v1/admin/packages", { method: "POST", json: pkg({ name: "Copy" }), cookie })).status).toBe(409);
    const b = await body(await call("/v1/admin/packages", { method: "POST", json: pkg({ slug: "adm-silver", name: "Silver", isPick: true }), cookie }));
    const list = (await body(await call("/v1/admin/packages", { cookie }))).packages as { id: string; isPick: boolean; includes: string }[];
    expect(list.filter((p) => p.isPick).map((p) => p.id)).toEqual([b.id]);
    expect(list.find((p) => p.id === id)?.includes).toBeTruthy();

    const bad = await call(`/v1/admin/packages/${id}`, { method: "PUT", json: pkg({ episodeMinMin: 60, episodeMaxMin: 30 }), cookie });
    expect(bad.status).toBe(400);
    expect((await call(`/v1/admin/packages/${id}`, { method: "PUT", json: pkg({ priceBirr: 55000 }), cookie })).status).toBe(200);
    expect((await body(await call(`/v1/admin/packages/${id}`, { cookie }))).package.priceBirr).toBe(55000);
  });

  test("upload a photo to the bucket, describe it, and only delete it once unused", async () => {
    const jpeg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#d0a464" } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array(jpeg)], "gold-test.jpg", { type: "image/jpeg" }));
    const up = await app.request("/v1/admin/photos", { method: "POST", body: fd, headers: { Origin: ADMIN, Cookie: cookie } });
    expect(up.status).toBe(201);
    photoId = (await body(up)).id;

    const photos = (await body(await call("/v1/admin/photos", { cookie }))).photos as { id: string; thumb: string; alt: string }[];
    const p = photos.find((x) => x.id === photoId)!;
    expect(p.alt).toBe("gold test");
    const key = p.thumb.replace("http://127.0.0.1:9030/norey-test/", "");
    await s3.send(new HeadObjectCommand({ Bucket: "norey-test", Key: key })); // really in the bucket

    expect((await call(`/v1/admin/photos/${photoId}`, { method: "PATCH", json: { alt: "A gold card" }, cookie })).status).toBe(200);

    // used by a package: can't be deleted
    const [silver] = await db.select().from(schema.packages).where(eq(schema.packages.slug, "adm-silver"));
    expect((await call(`/v1/admin/packages/${silver.id}`, { method: "PUT", json: pkg({ slug: "adm-silver", name: "Silver", photoId }), cookie })).status).toBe(200);
    const inUse = await call(`/v1/admin/photos/${photoId}`, { method: "DELETE", cookie });
    expect(inUse.status).toBe(409);
    expect((await body(inUse)).message).toMatch(/package Silver/);

    expect((await call(`/v1/admin/packages/${silver.id}`, { method: "PUT", json: pkg({ slug: "adm-silver", name: "Silver", photoId: "" }), cookie })).status).toBe(200);
    expect((await call(`/v1/admin/photos/${photoId}`, { method: "DELETE", cookie })).status).toBe(200);
    await expect(s3.send(new HeadObjectCommand({ Bucket: "norey-test", Key: key }))).rejects.toThrow(); // files gone too
  });

  test("not a photo, or no file: refused", async () => {
    const fd = new FormData();
    fd.append("file", new File([new TextEncoder().encode("<svg/>")], "x.svg", { type: "image/svg+xml" }));
    expect((await app.request("/v1/admin/photos", { method: "POST", body: fd, headers: { Origin: ADMIN, Cookie: cookie } })).status).toBe(400);
    expect((await app.request("/v1/admin/photos", { method: "POST", body: new FormData(), headers: { Origin: ADMIN, Cookie: cookie } })).status).toBe(400);
  });

  test("site text: defaults until saved, checked against its schema, then shown on the site", async () => {
    const before = await body(await call("/v1/admin/content/booking", { cookie }));
    expect(before.value.dailyCapacity).toBe(1);
    expect((await call("/v1/admin/content/booking", { method: "PUT", json: { value: { ...before.value, dailyCapacity: 99 } }, cookie })).status).toBe(400);
    expect((await call("/v1/admin/content/nope", { cookie })).status).toBe(404);
    expect((await call("/v1/admin/content/booking", { method: "PUT", json: { value: { ...before.value, dailyCapacity: 2 } }, cookie })).status).toBe(200);
    expect((await body(await call("/v1/admin/content/booking", { cookie }))).value.dailyCapacity).toBe(2);
    expect((await body(await app.request("/v1/site"))).content.booking.dailyCapacity).toBe(2);
    expect((await body(await call("/v1/admin/content/faq", { cookie }))).tokens).toBeTruthy();
  });

  test("a photo used in site text can't be deleted, and a deleted photo can't be chosen", async () => {
    const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#808080" } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array(jpeg)], "hero.jpg", { type: "image/jpeg" }));
    const id: string = (await body(await app.request("/v1/admin/photos", { method: "POST", body: fd, headers: { Origin: ADMIN, Cookie: cookie } }))).id;
    const hero = (await body(await call("/v1/admin/content/hero", { cookie }))).value;
    // written in capitals: still recognised as the same photo
    expect((await call("/v1/admin/content/hero", { method: "PUT", json: { value: { ...hero, photo: id.toUpperCase() } }, cookie })).status).toBe(200);
    const inUse = await call(`/v1/admin/photos/${id}`, { method: "DELETE", cookie });
    expect(inUse.status).toBe(409);
    expect((await body(inUse)).message).toMatch(/site text/);
    expect((await call("/v1/admin/content/hero", { method: "PUT", json: { value: { ...hero, photo: null } }, cookie })).status).toBe(200);
    expect((await call(`/v1/admin/photos/${id}`, { method: "DELETE", cookie })).status).toBe(200);
    const gone = await call("/v1/admin/content/hero", { method: "PUT", json: { value: { ...hero, photo: id } }, cookie });
    expect(gone.status).toBe(400);
    expect((await body(gone)).message).toMatch(/deleted/);
  });
});

describe("password and sign-out", () => {
  test("changing the password signs out every other session", async () => {
    // five wrong guesses at the current password, then a wait
    for (let i = 0; i < 5; i++) expect((await call("/v1/auth/password", { method: "POST", json: { current: `wrong-${i}`, next: "another-long-password" }, cookie })).status).toBe(400);
    expect((await call("/v1/auth/password", { method: "POST", json: { current: PASSWORD, next: "another-long-password" }, cookie })).status).toBe(429);
    await sql`delete from rate_limits where key like 'password:%'`;
    const other = await signIn();
    expect((await call("/v1/auth/password", { method: "POST", json: { current: PASSWORD, next: "short" }, cookie })).status).toBe(400);
    const r = await call("/v1/auth/password", { method: "POST", json: { current: PASSWORD, next: "another-long-password" }, cookie });
    expect(r.status).toBe(200);
    const fresh = cookieFrom(r);
    expect((await call("/v1/auth/me", { cookie: other })).status).toBe(401);
    expect((await call("/v1/auth/me", { cookie })).status).toBe(401);
    expect((await call("/v1/auth/me", { cookie: fresh })).status).toBe(200);
    cookie = fresh;
  });

  test("signing out ends the session", async () => {
    expect((await call("/v1/auth/logout", { method: "POST", cookie })).status).toBe(200);
    expect((await call("/v1/auth/me", { cookie })).status).toBe(401);
  });
});
