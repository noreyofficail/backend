import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createApp } from "../app";
import { db, schema, sql } from "../db";
import { drainBackground } from "../lib/background";
import { addMonths, todayInAddis } from "../lib/dates";

const app = createApp();
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test bodies are checked by the assertions
const body = async (r: Response): Promise<any> => r.json();
const SECRET = "test-proxy-secret-test-proxy-secret";
const WEB = "http://127.0.0.1:3300";

// A date the form allows: two months from today in Addis.
const day = addMonths(todayInAddis(), 2);
let n = 0;
/** Each booking test comes from its own visitor, so the rate limit only counts where it is meant to. */
const fromVisitor = (ip = `10.0.0.${++n}`) => ({ "Content-Type": "application/json", Authorization: `Bearer ${SECRET}`, "X-Visitor-IP": ip });
const form = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ date: day, package: null, venue: "Skylight", city: "Addis Ababa", who: "Her sister\nHis best man", role: "couple", name: "Hanna", phone: "+251 911 234 567", website: "", ...over });
const book = (body: string, headers: Record<string, string> = fromVisitor()) => app.request("/v1/bookings", { method: "POST", headers, body });

beforeAll(async () => {
  await db.insert(schema.packages).values([
    { slug: "hubii", name: "Hubii", priceBirr: 42000, sort: 2, isPick: true, cameras: 2, recordingMaxMin: 90, episodeMinMin: 60, episodeMaxMin: 60, gallery: true, line: "l", glance: "g", filmLine: "f" },
    { slug: "old", name: "Old", priceBirr: 1000, sort: 9, isActive: false, cameras: 1, recordingMaxMin: 30, episodeMinMin: 10, episodeMaxMin: 20, line: "l", glance: "g", filmLine: "f" },
  ]);
});
afterAll(async () => {
  await drainBackground(5000);
  await sql.end();
});

describe("reads", () => {
  test("health checks the database", async () => {
    const r = await app.request("/health");
    expect(r.status).toBe(200);
    expect((await body(r)).status).toBe("ok");
  });

  test("site data: every section (defaults when unsaved) and only active packages", async () => {
    const r = await app.request("/v1/site");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const d = await body(r);
    expect(Object.keys(d.content)).toContain("hero");
    expect(d.packages.map((p: { slug: string }) => p.slug)).toEqual(["hubii"]);
    expect(d.packages[0]).toMatchObject({ name: "Hubii", priceBirr: 42000, photo: null });
  });

  test("availability: asks for a month, lists blocked days", async () => {
    expect((await app.request("/v1/availability")).status).toBe(400);
    expect((await app.request("/v1/availability?month=2027-13")).status).toBe(400);
    await db.insert(schema.blockedDates).values({ day: addMonths(day, 1), reason: "holiday" });
    const r = await app.request(`/v1/availability?month=${addMonths(day, 1).slice(0, 7)}`);
    expect(await body(r)).toEqual({ unavailable: [addMonths(day, 1)] });
  });

  test("only the website may call from a browser (CORS)", async () => {
    const ok = await app.request("/v1/site", { headers: { Origin: WEB } });
    expect(ok.headers.get("access-control-allow-origin")).toBe(WEB);
    const other = await app.request("/v1/site", { headers: { Origin: "https://evil.example" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("bookings", () => {
  test("saves a request with a reference and records the alerts (both off here)", async () => {
    const r = await book(form({ package: "hubii" }));
    expect(r.status).toBe(201);
    const { ref } = await body(r);
    expect(ref).toMatch(/^NR-[2-9A-HJKMNP-Z]{5}$/);
    await drainBackground(5000);
    const [row] = await db.select().from(schema.bookings).where(eq(schema.bookings.ref, ref));
    expect(row).toMatchObject({ status: "new", weddingDate: day, packageName: "Hubii", priceBirr: 42000, role: "couple", name: "Hanna", whoSitsDown: "Her sister\nHis best man" });
    expect(row.alerts).toEqual({ email: "off", telegram: "off" });
  });

  test("“help me choose” and “no date yet” are allowed", async () => {
    const r = await book(form({ date: null, package: null }));
    expect(r.status).toBe(201);
  });

  test("checks the details", async () => {
    expect((await book(form({ name: "H" }))).status).toBe(400);
    expect((await book(form({ phone: "12" }))).status).toBe(400);
    expect((await book(form({ role: "guest" }))).status).toBe(400);
    expect((await book(form({ date: todayInAddis() }))).status).toBe(400); // from tomorrow only
    expect((await book("not json")).status).toBe(400);
  });

  test("a package that is not offered is refused", async () => {
    const r = await book(form({ package: "old" }));
    expect(r.status).toBe(400);
    expect((await body(r)).error).toBe("package_gone");
  });

  test("a blocked or fully booked day is refused", async () => {
    expect((await book(form({ date: addMonths(day, 1) }))).status).toBe(409);
    // one confirmed wedding fills a day (daily capacity 1 by default)
    const full = addMonths(day, 3);
    const r = await book(form({ date: full }));
    const { ref } = await body(r);
    await db.update(schema.bookings).set({ status: "confirmed" }).where(eq(schema.bookings.ref, ref));
    const again = await book(form({ date: full }));
    expect(again.status).toBe(409);
    expect((await body(again)).error).toBe("date_taken");
  });

  test("the hidden field: kept for Yeron to judge, marked, without alerts (phones' autofill fills it too)", async () => {
    const r = await book(form({ website: "http://spam", name: "Autofilled" }));
    expect(r.status).toBe(201);
    const { ref } = await body(r);
    expect(ref).toMatch(/^NR-[2-9A-Z]{5}$/);
    const [saved] = await db.select().from(schema.bookings).where(eq(schema.bookings.ref, ref));
    expect(saved).toMatchObject({ name: "Autofilled", status: "new", alerts: { email: "skipped", telegram: "skipped" } });
    expect(saved.adminNotes).toMatch(/Possible spam/);
  });

  test("the hidden field has its own limit: a bot never uses up a real visitor's turns", async () => {
    const ip = "196.188.7.7";
    for (let i = 0; i < 5; i++) expect((await book(form({ date: null, website: "x" }), fromVisitor(ip))).status).toBe(201);
    expect((await book(form({ date: null, website: "x" }), fromVisitor(ip))).status).toBe(429);
    expect((await book(form({ date: null }), fromVisitor(ip))).status).toBe(201);
  });

  test("at most 20 spam-trap bookings an hour from everyone together; past that the visitor is told it failed", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 25; i++) codes.push((await book(form({ date: null, website: "x" }), fromVisitor(`196.189.0.${i}`))).status);
    expect(codes.filter((c) => c === 201).length).toBeLessThanOrEqual(20);
    expect(codes.at(-1)).toBe(429);
    // real visitors are not affected by the cap
    expect((await book(form({ date: null }), fromVisitor("196.189.1.1"))).status).toBe(201);
  });

  test("a number pasted from WhatsApp (invisible direction marks, typographic dashes) is accepted and saved clean", async () => {
    const r = await book(form({ phone: "\u202A+251 91\u2011234\u20135678\u202C\u200E" }));
    expect(r.status).toBe(201);
    const [saved] = await db.select().from(schema.bookings).where(eq(schema.bookings.ref, (await body(r)).ref));
    expect(saved.phone).toBe("+251 91-234-5678");
    expect((await book(form({ phone: "call me +251 91" }))).status).toBe(400);
  });

  test("a browser on another site is refused", async () => {
    expect((await book(form(), { ...fromVisitor(), Origin: "https://evil.example" })).status).toBe(403);
    expect((await book(form(), { ...fromVisitor(), Origin: WEB })).status).toBe(201);
  });

  test("five requests an hour per visitor; the forwarded address counts only with the secret", async () => {
    const ip = "196.188.1.1";
    for (let i = 0; i < 5; i++) expect((await book(form({ date: null }), fromVisitor(ip))).status).toBe(201);
    expect((await book(form({ date: null }), fromVisitor(ip))).status).toBe(429);
    // another visitor is not affected
    expect((await book(form({ date: null }), fromVisitor("196.188.1.2"))).status).toBe(201);
    // without the secret, X-Visitor-IP is ignored and the caller's own address is used
    const spoof = { "Content-Type": "application/json", Authorization: "Bearer wrong-secret-wrong-secret-xx", "X-Visitor-IP": "196.188.9.9", "X-Forwarded-For": "196.188.1.1" };
    expect((await book(form({ date: null }), spoof)).status).toBe(429);
  });

  test("requests with mistakes don't use up a visitor's five", async () => {
    const ip = "196.188.2.1";
    for (let i = 0; i < 6; i++) expect((await book(form({ name: "" }), fromVisitor(ip))).status).toBe(400);
    expect((await book(form({ date: null }), fromVisitor(ip))).status).toBe(201);
  });
});
