/** HMAC signing for internal calls from background functions to Next routes. Function-safe. */
import { createHmac, timingSafeEqual } from "node:crypto";

function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return `internal:${s}`;
}

export function signBody(body: string, ts = Date.now()): string {
  return `${ts}.${createHmac("sha256", secret()).update(`${ts}.${body}`).digest("hex")}`;
}

/** Valid for 5 minutes, so a captured request can't be replayed later. */
export function verifyBody(body: string, header: string | null, now = Date.now()): boolean {
  if (!header) return false;
  const [ts, mac] = header.split(".");
  if (!ts || !mac || Math.abs(now - Number(ts)) > 300_000) return false;
  const expected = createHmac("sha256", secret()).update(`${ts}.${body}`).digest("hex");
  return expected.length === mac.length && timingSafeEqual(Buffer.from(expected), Buffer.from(mac));
}
