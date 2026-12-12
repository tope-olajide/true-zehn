/**
 * Crypto for integrations. Usable from Next routes and Netlify background functions alike (no
 * framework imports). Secrets come from env only and are never logged.
 */
import { createCipheriv, createDecipheriv, createHmac, createSign, randomBytes, timingSafeEqual } from "node:crypto";

function key(): Buffer {
  const raw = process.env.TRUEZEHN_ENCRYPTION_KEY;
  if (!raw) throw new Error("TRUEZEHN_ENCRYPTION_KEY is not set");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("TRUEZEHN_ENCRYPTION_KEY must be 32 bytes (base64)");
  return k;
}

/** AES-256-GCM. Output: base64url(iv).base64url(tag).base64url(ciphertext). */
export function encrypt(plaintext: string, k: Buffer = key()): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(token: string, k: Buffer = key()): string {
  const [iv, tag, body] = token.split(".").map((p) => Buffer.from(p, "base64url"));
  if (!iv || !tag || !body) throw new Error("Malformed ciphertext");
  const d = createDecipheriv("aes-256-gcm", k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

/** Verifies GitHub's X-Hub-Signature-256 header over the raw body, in constant time. */
export function verifyWebhookSignature(secret: string, rawBody: string, header: string | null): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`);
  const given = Buffer.from(header);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Signed, expiring state for OAuth-style redirects: binds the flow to a user and purpose. */
export function signState(payload: Record<string, string>, secret: string, ttlSeconds = 900, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(now / 1000) + ttlSeconds })).toString("base64url");
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verifyState(state: string | null, secret: string, now = Date.now()): Record<string, string> | null {
  if (!state) return null;
  const [body, mac] = state.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  if (expected.length !== mac.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(mac))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, string | number>;
    if (typeof data.exp !== "number" || data.exp * 1000 < now) return null;
    const { exp: _exp, ...rest } = data;
    return rest as Record<string, string>;
  } catch {
    return null;
  }
}

/** GitHub App JWT (RS256), valid 9 minutes, issued 60 s in the past to allow clock drift. */
export function appJwt(appId: string, privateKeyPem: string, now = Date.now()): string {
  const iat = Math.floor(now / 1000) - 60;
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({ iat, exp: iat + 540, iss: appId })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(privateKeyPem).toString("base64url");
  return `${unsigned}.${sig}`;
}
