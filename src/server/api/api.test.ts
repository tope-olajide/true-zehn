import { describe, expect, it } from "vitest";
import { apiIdempotencyKey, applyMapping, hasScope, mappingProblem, parseApiKey, readPath, signWebhook, sourceSlug, verifyWebhook, webhookUrlProblem } from "./rules";

const key = "tzak_" + "a".repeat(43);

describe("@FR-055 @FR-068 API keys and scopes", () => {
  it("accepts only Bearer tzak_ keys of the right length", () => {
    expect(parseApiKey(`Bearer ${key}`)).toBe("a".repeat(43));
    expect(parseApiKey(`Bearer tzct_${"a".repeat(43)}`)).toBeNull(); // capture tokens aren't API keys
    expect(parseApiKey("Bearer tzak_short")).toBeNull();
    expect(parseApiKey(null)).toBeNull();
  });
  it("a key can only do what its scopes say", () => {
    expect(hasScope(["activities:read"], "activities:read")).toBe(true);
    expect(hasScope(["activities:read"], "activities:write")).toBe(false);
    expect(hasScope(["library:write"], "activities:read")).toBe(false);
  });
  it("idempotency keys are scoped to the API key, hashed, and stable", () => {
    const a = apiIdempotencyKey("tok1", "release-1.8", "x");
    expect(a).toBe(apiIdempotencyKey("tok1", "release-1.8", "y"));
    expect(a).not.toBe(apiIdempotencyKey("tok2", "release-1.8", "x"));
    expect(a).not.toContain("release");
    expect(apiIdempotencyKey("tok1", null, "fallback")).toBe("api:tok1:fallback");
  });
});

describe("@FR-068 webhook signature format", () => {
  const now = 1_765_600_000_000;
  it("t=<unix>,v1=<hex HMAC of t.body>, verified in constant time within 5 minutes", () => {
    const sig = signWebhook("whsec_x", '{"a":1}', now);
    expect(sig).toMatch(/^t=1765600000,v1=[a-f0-9]{64}$/);
    expect(verifyWebhook("whsec_x", '{"a":1}', sig, now)).toBe(true);
    expect(verifyWebhook("whsec_x", '{"a":2}', sig, now)).toBe(false);
    expect(verifyWebhook("whsec_y", '{"a":1}', sig, now)).toBe(false);
    expect(verifyWebhook("whsec_x", '{"a":1}', sig, now + 6 * 60_000)).toBe(false);
    expect(verifyWebhook("whsec_x", '{"a":1}', "garbage", now)).toBe(false);
  });
  it("targets must be public https URLs", () => {
    expect(webhookUrlProblem("https://hooks.example.com/tz")).toBeNull();
    expect(webhookUrlProblem("http://hooks.example.com/tz")).toMatch(/https/);
    expect(webhookUrlProblem("https://127.0.0.1/x")).toMatch(/public/);
    expect(webhookUrlProblem("https://localhost/x")).toMatch(/public/);
    expect(webhookUrlProblem("https://u:p@example.com/x")).toMatch(/passwords/);
  });
});

describe("@FR-031 custom source mapping", () => {
  const m = { externalId: "id", title: "summary", kind: "type", kindMap: { deploy: "shipped" }, url: "links.html", occurredAt: "at", userEmail: "author.email" };
  const now = new Date("2026-12-16T12:00:00Z");
  it("maps fields by dotted path, translates kinds, and keeps times and emails tidy", () => {
    const r = applyMapping(m, { id: 42, summary: "Deployed web 1.8", type: "deploy", links: { html: "https://ci.example.com/42" }, at: "2026-12-15T10:00:00Z", author: { email: "ADA@Example.com" } }, now);
    expect(r).toEqual({ ok: true, value: { externalId: "42", title: "Deployed web 1.8", kind: "shipped", url: "https://ci.example.com/42", body: null, occurredAt: new Date("2026-12-15T10:00:00Z"), userEmail: "ada@example.com" } });
  });
  it("unknown kinds use the default; missing ids are skipped with a reason; unix seconds work", () => {
    const r = applyMapping({ ...m, defaultKind: "decision" }, { id: "x", summary: "Hi", type: "weird", at: "1765800000" }, now);
    expect(r.ok && r.value.kind).toBe("decision");
    expect(r.ok && r.value.occurredAt.toISOString()).toBe("2025-12-15T12:00:00.000Z");
    expect(applyMapping(m, { summary: "no id" }, now)).toEqual({ ok: false, reason: 'No value at "id" (the unique id).' });
    expect(applyMapping(m, [1, 2], now).ok).toBe(false);
  });
  it("never walks the prototype, and validates mapping paths", () => {
    expect(readPath({ a: 1 }, "__proto__.polluted")).toBeUndefined();
    expect(readPath({ a: { b: [{ c: 3 }] } }, "a.b.0.c")).toBe(3);
    expect(mappingProblem({ externalId: "id", title: "summary" })).toBeNull();
    expect(mappingProblem({ externalId: "id" })).toMatch(/title/);
    expect(mappingProblem({ externalId: "id", title: "t", kindMap: { a: "nonsense" } })).toMatch(/Kinds/);
    expect(sourceSlug("Deploy Bot!")).toBe("deploy-bot");
  });
});
