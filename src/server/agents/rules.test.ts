import { describe, expect, it } from "vitest";
import { agentActivitySchema, agentCheckinSchema, parseBearer, tokenAllows, type TokenEntry } from "./rules";

const tok = `tzat_${"a".repeat(43)}`;
const entry: TokenEntry = { tokenId: "t1", workspaceId: "w1", memberId: "m1", scopes: ["checkins:write"], expiresAt: "2027-01-01T00:00:00Z" };
const now = new Date("2026-12-12T00:00:00Z");

describe("@FR-099 agent tokens", () => {
  it("parses only well-formed bearer tokens", () => {
    expect(parseBearer(`Bearer ${tok}`)).toBe(tok);
    expect(parseBearer(`bearer ${tok}`)).toBe(tok);
    expect(parseBearer("Bearer nope")).toBeNull();
    expect(parseBearer(null)).toBeNull();
  });
  it("enforces scopes, expiry and revocation", () => {
    expect(tokenAllows(entry, "checkins:write", now)).toEqual({ ok: true });
    expect(tokenAllows(entry, "activities:write", now)).toMatchObject({ ok: false, status: 403 });
    expect(tokenAllows({ ...entry, revoked: true }, "checkins:write", now)).toMatchObject({ ok: false, status: 401 });
    expect(tokenAllows({ ...entry, expiresAt: "2026-12-01T00:00:00Z" }, "checkins:write", now)).toMatchObject({ ok: false, status: 401 });
    expect(tokenAllows(null, "checkins:write", now)).toMatchObject({ ok: false, status: 401 });
  });
});

describe("@FR-099 agent payloads", () => {
  it("accepts a check-in and rejects unknown fields (no smuggled role or member ids)", () => {
    expect(agentCheckinSchema.safeParse({ progress: "Built Task 12", team: "core", blockers: [{ text: "Need review", waitingOn: "Ada_1" }] }).success).toBe(true);
    expect(agentCheckinSchema.safeParse({ progress: "x", memberId: "someone-else" }).success).toBe(false);
    expect(agentCheckinSchema.safeParse({ reflection: "private" }).success).toBe(false);
    expect(agentCheckinSchema.safeParse({}).success).toBe(false);
  });
  it("requires a stable id on activities and allows only shared visibility", () => {
    expect(agentActivitySchema.safeParse({ id: "release-v1.2", kind: "shipped", title: "Released v1.2" }).success).toBe(true);
    expect(agentActivitySchema.safeParse({ kind: "shipped", title: "Released v1.2" }).success).toBe(false);
    expect(agentActivitySchema.safeParse({ id: "x1", kind: "shipped", title: "Released", visibility: "private" }).success).toBe(false);
    expect(agentActivitySchema.safeParse({ id: "x1", kind: "action", title: "Do it" }).success).toBe(false);
  });
});
