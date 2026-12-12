import { describe, expect, it } from "vitest";
import { hashToken, looksLikeToken, newToken } from "./tokens";

describe("tokens", () => {
  it("are unique, well-formed, and hashed deterministically", () => {
    const a = newToken();
    const b = newToken();
    expect(a).not.toBe(b);
    expect(looksLikeToken(a)).toBe(true);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(hashToken(b));
    expect(hashToken(a)).toHaveLength(64);
  });
  it("rejects malformed input", () => {
    expect(looksLikeToken("")).toBe(false);
    expect(looksLikeToken("abc")).toBe(false);
    expect(looksLikeToken("a".repeat(42) + "/")).toBe(false);
  });
});
