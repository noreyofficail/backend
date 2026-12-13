import assert from "node:assert/strict";
import { test } from "vitest";
import { cleanIp, clientIp, ipBucket } from "../lib/request";

test("ipBucket keeps IPv4 and groups IPv6 by its /64 network", () => {
  assert.equal(ipBucket("196.188.10.20"), "196.188.10.20");
  assert.equal(ipBucket("2a0d:5600:24:abcd:1:2:3:4"), "2a0d:5600:24:abcd::/64");
  assert.equal(ipBucket("2a0d:5600:24:abcd:ffff::1"), "2a0d:5600:24:abcd::/64");
  assert.equal(ipBucket("2a0d:5600:0024:ABCD::"), "2a0d:5600:24:abcd::/64");
  assert.equal(ipBucket("2a0d::1"), "2a0d:0:0:0::/64");
  assert.equal(ipBucket("::1"), "0:0:0:0::/64");
  assert.equal(ipBucket("fe80::1%eth0"), "fe80:0:0:0::/64");
  assert.equal(ipBucket("::ffff:196.188.10.20"), "196.188.10.20");
  assert.equal(ipBucket("64:ff9b::196.188.10.20"), "64:ff9b:0:0::/64");
  assert.equal(ipBucket("local"), "local");
});

test("ipBucket turns IPv4-mapped addresses back into IPv4 however they are written", () => {
  assert.equal(ipBucket("0:0:0:0:0:ffff:196.188.10.20"), "196.188.10.20");
  assert.equal(ipBucket("::ffff:c4bc:a14"), "196.188.10.20");
  assert.equal(ipBucket("::FFFF:196.188.10.20"), "196.188.10.20");
});

test("cleanIp keeps only real addresses, without ports, brackets or zone ids", () => {
  assert.equal(cleanIp("196.188.1.1"), "196.188.1.1");
  assert.equal(cleanIp(" 196.188.1.1:51234 "), "196.188.1.1");
  assert.equal(cleanIp("[2001:db8::1]:443"), "2001:db8::1");
  assert.equal(cleanIp("[2001:db8::1]"), "2001:db8::1");
  assert.equal(cleanIp("2001:db8::1"), "2001:db8::1");
  assert.equal(cleanIp("fe80::1%eth0"), "fe80::1");
  assert.equal(cleanIp("::ffff:172.17.0.1"), "::ffff:172.17.0.1");
  for (const junk of ["", "unknown", "local", "1.2.3", "999.1.1.1", "evil.example", "1.2.3.4, 5.6.7.8", null, undefined]) {
    assert.equal(cleanIp(junk), null, String(junk));
  }
});

test("clientIp reads hops from the right, and never falls back to a header the client controls", () => {
  const h = (xff?: string, extra: Record<string, string> = {}) => new Headers({ ...(xff === undefined ? {} : { "x-forwarded-for": xff }), ...extra });
  assert.equal(clientIp(h("9.9.9.9, 5.6.7.8"), 1), "5.6.7.8"); // a visitor can only add on the left
  assert.equal(clientIp(h("9.9.9.9, 5.6.7.8, 10.0.0.2"), 2), "5.6.7.8");
  assert.equal(clientIp(h("5.6.7.8:40000"), 1), "5.6.7.8");
  assert.equal(clientIp(h("5.6.7.8"), 9), "5.6.7.8"); // more hops than entries: the leftmost
  assert.equal(clientIp(h(undefined, { "x-real-ip": "1.1.1.1" }), 1), "unknown");
  assert.equal(clientIp(h("garbage"), 1), "unknown");
  assert.equal(clientIp(h("5.6.7.8"), 0), "unknown");
});
