import { createHmac, timingSafeEqual } from "node:crypto";

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** JSON request with a timeout; throws ProviderError with a short, safe message on failure. */
export async function api<T>(url: string, init: RequestInit & { label: string }): Promise<T> {
  const res = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  const text = await res.text().catch(() => "");
  if (!res.ok) throw new ProviderError(`${init.label} ${res.status}`, res.status);
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new ProviderError(`${init.label} sent a response TrueZehn couldn't read`, res.status);
  }
}

export const bearer = (token: string, extra: Record<string, string> = {}) => ({ Authorization: `Bearer ${token}`, Accept: "application/json", ...extra });

/** Constant-time compare of two hex strings (lengths may differ). */
export function hexEqual(a: string, b: string): boolean {
  if (!/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b)) return false;
  const x = Buffer.from(a.toLowerCase(), "hex");
  const y = Buffer.from(b.toLowerCase(), "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

export const hmacHex = (secret: string, body: string) => createHmac("sha256", secret).update(body, "utf8").digest("hex");

/** HS256 JWT check (Atlassian signs OAuth app webhooks with the app's client secret). */
export function verifyHs256Jwt(token: string, secret: string, now = Date.now()): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  let header: { alg?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (header.alg !== "HS256") return null;
  const expected = createHmac("sha256", secret).update(`${h}.${p}`).digest();
  const given = Buffer.from(s, "base64url");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (typeof payload.exp === "number" && payload.exp * 1000 < now - 60_000) return null;
  return payload;
}

export const clip = (s: string | null | undefined, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : null);
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
