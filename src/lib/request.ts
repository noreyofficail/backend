// Small pure helpers for reading requests. No database, so they are unit-tested directly.
import { isIP, isIPv6 } from "node:net";

/**
 * An address as a proxy wrote it, reduced to the bare IP: "[2001:db8::1]:443" and "1.2.3.4:5678"
 * lose the port, a zone id is dropped. Anything that is not an IP gives null, so junk can never
 * become a rate-limit bucket of its own.
 */
export function cleanIp(raw: string | null | undefined): string | null {
  let s = (raw ?? "").trim();
  const bracketed = s.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketed) s = bracketed[1];
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(":"));
  s = s.split("%")[0];
  return isIP(s) ? s : null;
}

/**
 * The caller's IP: `hops` entries from the right of X-Forwarded-For, which is where the proxies we
 * trust put the address they saw (a client can only add entries to the left). When there is no
 * usable address, every such request shares the "unknown" bucket: never a header the client controls.
 */
export function clientIp(headers: Headers, hops: number): string {
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const picked = hops > 0 && chain.length > 0 ? chain[Math.max(0, chain.length - hops)] : null;
  return cleanIp(picked) ?? "unknown";
}

/**
 * The bucket an address is rate-limited under. IPv4 as it is. IPv6 by its /64 network: one
 * home or phone connection usually gets a whole /64 and could otherwise rotate through it.
 */
export function ipBucket(ip: string): string {
  const addr = ip.split("%")[0]; // drop a zone id such as fe80::1%eth0
  if (!isIPv6(addr)) return ip;
  const mapped = addr.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) return mapped[1];
  const [head, tail] = addr.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const width = (parts: string[]) => parts.reduce((n, p) => n + (p.includes(".") ? 2 : 1), 0);
  const groups = tail === undefined ? h : [...h, ...Array<string>(8 - width(h) - width(t)).fill("0"), ...t];
  const n = groups.map((g) => (g.includes(".") ? g : parseInt(g, 16)));
  // ::ffff:a.b.c.d written out in full or in hex is still one IPv4 visitor.
  if (n.slice(0, 5).every((g) => g === 0) && n[5] === 0xffff) {
    if (typeof n[6] === "string") return n[6];
    const [a, b] = [n[6] as number, n[7] as number];
    return [a >> 8, a & 255, b >> 8, b & 255].join(".");
  }
  return n.slice(0, 4).map((g) => g.toString(16)).join(":") + "::/64";
}
