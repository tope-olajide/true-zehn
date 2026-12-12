import { createHmac, generateKeyPairSync, createVerify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appJwt, decrypt, encrypt, signState, verifyState, verifyWebhookSignature } from "./crypto";
import { buildManifest, fromIssue, fromPullRequest, fromRelease, fromWebhook } from "./normalize";

const KEY = Buffer.alloc(32, 7);

describe("@FR-093 credential encryption", () => {
  it("round-trips and detects tampering", () => {
    const c = encrypt('{"pem":"secret"}', KEY);
    expect(c).not.toContain("secret");
    expect(decrypt(c, KEY)).toBe('{"pem":"secret"}');
    const [iv, tag, body] = c.split(".");
    const flipped = Buffer.from(body, "base64url");
    flipped[0] ^= 1;
    expect(() => decrypt([iv, tag, flipped.toString("base64url")].join("."), KEY)).toThrow();
    expect(() => decrypt(c, Buffer.alloc(32, 8))).toThrow();
  });
});

describe("@FR-024 webhook signatures", () => {
  const body = '{"action":"opened"}';
  const good = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
  it("accepts a valid signature and rejects anything else", () => {
    expect(verifyWebhookSignature("s3cret", body, good)).toBe(true);
    expect(verifyWebhookSignature("wrong", body, good)).toBe(false);
    expect(verifyWebhookSignature("s3cret", body + " ", good)).toBe(false);
    expect(verifyWebhookSignature("s3cret", body, null)).toBe(false);
    expect(verifyWebhookSignature("s3cret", body, "sha1=abc")).toBe(false);
  });
});

describe("signed state", () => {
  it("verifies, expires, and rejects tampering", () => {
    const now = Date.now();
    const s = signState({ ws: "w1", user: "u1" }, "k", 60, now);
    expect(verifyState(s, "k", now)).toEqual({ ws: "w1", user: "u1" });
    expect(verifyState(s, "k", now + 61_000)).toBeNull();
    expect(verifyState(s, "other", now)).toBeNull();
    expect(verifyState(`${s}x`, "k", now)).toBeNull();
    expect(verifyState(null, "k", now)).toBeNull();
  });
});

describe("GitHub App JWT", () => {
  it("is RS256-signed with the app id as issuer", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwt = appJwt("12345", privateKey.export({ type: "pkcs1", format: "pem" }).toString(), 1_700_000_000_000);
    const [h, p, sig] = jwt.split(".");
    expect(JSON.parse(Buffer.from(p, "base64url").toString())).toEqual({ iat: 1_699_999_940, exp: 1_700_000_480, iss: "12345" });
    expect(createVerify("RSA-SHA256").update(`${h}.${p}`).verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
  });
});

describe("@FR-024 @FR-025 @FR-026 normalization", () => {
  const pr = { id: 9, number: 42, title: "Add login", html_url: "https://github.com/o/r/pull/42", user: { login: "ada", type: "User" }, created_at: "2026-12-01T10:00:00Z", merged_at: "2026-12-02T10:00:00Z", draft: false, body: "Details" };
  it("turns a merged PR into opened + merged with stable keys and source fields", () => {
    const out = fromPullRequest(pr, "o/r");
    expect(out.map((a) => [a.key, a.kind])).toEqual([
      ["github:pr:9:opened", "progress"],
      ["github:pr:9:merged", "shipped"],
    ]);
    expect(out[1]).toMatchObject({ url: pr.html_url, externalId: "9", login: "ada", repo: "o/r", title: "Merged PR #42: Add login" });
    expect(out[1].occurredAt.toISOString()).toBe("2026-12-02T10:00:00.000Z");
  });
  it("backfill and webhooks produce the same keys (duplicates insert once)", () => {
    const hook = fromWebhook("pull_request", { action: "closed", pull_request: pr, repository: { full_name: "o/r" } });
    expect(hook.map((a) => a.key)).toEqual(["github:pr:9:merged"]);
    expect(fromWebhook("pull_request", { action: "opened", pull_request: { ...pr, merged_at: null }, repository: { full_name: "o/r" } }).map((a) => a.key)).toEqual(["github:pr:9:opened"]);
  });
  it("ignores bots, drafts, unplanned issues, draft releases and unknown events", () => {
    expect(fromPullRequest({ ...pr, user: { login: "dependabot[bot]", type: "Bot" } }, "o/r")).toEqual([]);
    expect(fromPullRequest({ ...pr, draft: true, merged_at: null }, "o/r")).toEqual([]);
    expect(fromIssue({ id: 1, number: 1, title: "x", html_url: "u", closed_at: "2026-12-01T00:00:00Z", state_reason: "not_planned" }, "o/r")).toEqual([]);
    expect(fromRelease({ id: 1, tag_name: "v1", html_url: "u", draft: true, published_at: null }, "o/r")).toEqual([]);
    expect(fromWebhook("star", { action: "created" })).toEqual([]);
  });
  it("closed issues and published releases", () => {
    expect(fromIssue({ id: 3, number: 7, title: "Bug", html_url: "u", user: { login: "bea" }, closed_by: { login: "ada" }, closed_at: "2026-12-01T00:00:00Z" }, "o/r")[0]).toMatchObject({ key: "github:issue:3:closed", login: "ada" });
    expect(fromRelease({ id: 5, tag_name: "v1.0", name: "First", html_url: "u", author: { login: "ada" }, published_at: "2026-12-03T00:00:00Z" }, "o/true-zehn")[0]).toMatchObject({ key: "github:release:5", kind: "shipped", title: "Released First in true-zehn" });
  });
});

describe("manifest", () => {
  it("is read-only and points webhooks at this deploy", () => {
    const m = buildManifest("https://truezehn.netlify.app", "TrueZehn");
    expect(m.hook_attributes.url).toBe("https://truezehn.netlify.app/api/webhooks/github");
    expect(Object.values(m.default_permissions).every((p) => p === "read")).toBe(true);
    expect(m.public).toBe(false);
  });
});
