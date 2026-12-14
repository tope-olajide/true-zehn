/**
 * SSRF-safe URL fetching for "Save a link" (FR-032; architecture §SSRF):
 * - http and https only, default ports only, no credentials in the URL;
 * - every DNS answer must be a public unicast address, and the connection is pinned to the
 *   checked address (no DNS rebinding between check and connect);
 * - redirects are followed by hand (at most 3) and each hop is checked again;
 * - 10 second timeout and a 2 MB body cap.
 */
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import ipaddr from "ipaddr.js";

export const MAX_BYTES = 2 * 1024 * 1024;
export const TIMEOUT_MS = 10_000;
export const MAX_REDIRECTS = 3;

export class FetchBlocked extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FetchBlocked";
  }
}

/** Only public unicast addresses. Blocks loopback, private, link-local (cloud metadata), CGNAT, multicast, reserved, and IPv4-mapped forms of those. */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  let ip = ipaddr.parse(address);
  if (ip.kind() === "ipv6" && (ip as ipaddr.IPv6).isIPv4MappedAddress()) ip = (ip as ipaddr.IPv6).toIPv4Address();
  return ip.range() === "unicast";
}

export function checkUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new FetchBlocked("That isn't a valid link.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new FetchBlocked("Only http and https links can be saved.");
  if (u.username || u.password) throw new FetchBlocked("Links with a username or password can't be fetched.");
  if (u.port && !((u.protocol === "https:" && u.port === "443") || (u.protocol === "http:" && u.port === "80"))) throw new FetchBlocked("Links on non-standard ports can't be fetched.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host) && !isPublicAddress(host)) throw new FetchBlocked("That address is private or local, so TrueZehn won't fetch it.");
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i.test(host)) throw new FetchBlocked("That address is private or local, so TrueZehn won't fetch it.");
  return u;
}

type Resolver = (host: string) => Promise<{ address: string; family: number }[]>;
const defaultResolver: Resolver = (host) => lookup(host, { all: true, verbatim: true });

/** Resolves a host and rejects it unless every address is public. Returns the address to pin. */
export async function resolvePublic(host: string, resolver: Resolver = defaultResolver): Promise<{ address: string; family: number }> {
  const bare = host.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(bare)) {
    if (!isPublicAddress(bare)) throw new FetchBlocked("That address is private or local, so TrueZehn won't fetch it.");
    return { address: bare, family: bare.includes(":") ? 6 : 4 };
  }
  let answers: { address: string; family: number }[];
  try {
    answers = await resolver(bare);
  } catch {
    throw new FetchBlocked("That site couldn't be found.");
  }
  if (!answers.length) throw new FetchBlocked("That site couldn't be found.");
  if (answers.some((a) => !isPublicAddress(a.address))) throw new FetchBlocked("That site points to a private or local address, so TrueZehn won't fetch it.");
  return answers[0];
}

export type Fetched = { url: string; contentType: string; body: Buffer };

function requestOnce(u: URL, pinned: { address: string; family: number }, deadline: number): Promise<{ status: number; location: string | null; contentType: string; body: Buffer }> {
  const lib = u.protocol === "https:" ? https : http;
  const pin: LookupFunction = (_host, opts, cb) => {
    if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [pinned]);
    else cb(null, pinned.address, pinned.family);
  };
  return new Promise((resolve, reject) => {
    const req = lib.request(
      u,
      {
        method: "GET",
        lookup: pin,
        headers: { "User-Agent": "TrueZehnBot/1.0 (+saves links for its users)", Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8", "Accept-Encoding": "identity" },
        timeout: Math.max(1000, deadline - Date.now()),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        const contentType = String(res.headers["content-type"] ?? "").toLowerCase();
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, location, contentType, body: Buffer.alloc(0) });
        }
        const declared = Number(res.headers["content-length"] ?? 0);
        if (declared > MAX_BYTES) {
          res.destroy();
          return reject(new FetchBlocked("That page is larger than 2 MB."));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            res.destroy();
            reject(new FetchBlocked("That page is larger than 2 MB."));
          } else chunks.push(c);
        });
        res.on("end", () => resolve({ status, location, contentType, body: Buffer.concat(chunks) }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new FetchBlocked("The site took longer than 10 seconds.")));
    req.on("error", (e) => reject(e instanceof FetchBlocked ? e : new FetchBlocked("The site couldn't be reached.")));
    req.end();
  });
}

export async function fetchSafe(raw: string, resolver: Resolver = defaultResolver): Promise<Fetched> {
  const deadline = Date.now() + TIMEOUT_MS;
  let u = checkUrl(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const pinned = await resolvePublic(u.hostname, resolver);
    const r = await requestOnce(u, pinned, deadline);
    if (r.status >= 300 && r.status < 400) {
      if (!r.location) throw new FetchBlocked("The site redirected without saying where.");
      if (hop === MAX_REDIRECTS) throw new FetchBlocked("The site redirected too many times.");
      u = checkUrl(new URL(r.location, u).toString());
      continue;
    }
    if (r.status >= 400) throw new FetchBlocked(`The site answered with an error (HTTP ${r.status}).`);
    return { url: u.toString(), contentType: r.contentType, body: r.body };
  }
  throw new FetchBlocked("The site redirected too many times.");
}

/**
 * POST JSON to a public HTTPS URL with the same pinned-DNS guard (outbound webhooks). Redirects
 * are not followed; the response body is read up to 4 KB.
 */
export async function postSafe(raw: string, body: string, headers: Record<string, string>, resolver: Resolver = defaultResolver): Promise<{ status: number; text: string }> {
  const u = checkUrl(raw);
  if (u.protocol !== "https:") throw new FetchBlocked("Webhooks must use https://.");
  const pinned = await resolvePublic(u.hostname, resolver);
  const pin: LookupFunction = (_host, opts, cb) => {
    if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [pinned]);
    else cb(null, pinned.address, pinned.family);
  };
  return new Promise((resolve, reject) => {
    const req = https.request(u, { method: "POST", lookup: pin, timeout: TIMEOUT_MS, headers: { "Content-Type": "application/json", "User-Agent": "TrueZehn-Webhooks/1.0", "Content-Length": String(Buffer.byteLength(body)), ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size <= 4096) chunks.push(c);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8").slice(0, 4096) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new FetchBlocked("The endpoint took longer than 10 seconds.")));
    req.on("error", reject);
    req.end(body);
  });
}
