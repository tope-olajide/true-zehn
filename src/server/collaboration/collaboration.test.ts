import { describe, expect, it } from "vitest";
import { mentionParts, parseMentions, summarizeReactions, threads, validateComment } from "./rules";

describe("@FR-065 mentions", () => {
  it("finds @usernames, lowercased and unique; not emails, not @@", () => {
    expect(parseMentions("Thanks @Bea_1 and @carl.d. Also @bea_1 again")).toEqual(["bea_1", "carl.d"]);
    expect(parseMentions("mail me at ada@example.com or @@nope")).toEqual([]);
    expect(parseMentions("(@dan) [@eve]")).toEqual(["dan", "eve"]);
  });
  it("caps mentions per comment", () => {
    expect(parseMentions(Array.from({ length: 15 }, (_, i) => `@user${i}`).join(" "))).toHaveLength(10);
  });
  it("highlights only mentions that were stored", () => {
    expect(mentionParts("hi @bea and @zed.", new Set(["bea"]))).toEqual([
      { text: "hi ", mention: false },
      { text: "@bea", mention: true },
      { text: " and @zed.", mention: false },
    ]);
  });
});

describe("@FR-023 @FR-065 comments, replies and reactions", () => {
  it("comments must have text and stay under the limit", () => {
    expect(validateComment("   ")).toEqual({ ok: false, error: "Write something first." });
    expect(validateComment(" ok \r\n")).toEqual({ ok: true, body: "ok" });
    expect(validateComment("x".repeat(4001)).ok).toBe(false);
  });
  it("threads: top-level oldest first, replies under their parent, orphans dropped", () => {
    const t = (id: string, parentId: string | null, m: number) => ({ id, parentId, createdAt: new Date(Date.UTC(2026, 11, 16, 9, m)) });
    const out = threads([t("b", null, 5), t("r2", "a", 7), t("a", null, 1), t("r1", "a", 3), t("x", "gone", 2)]);
    expect(out.map((c) => [c.id, c.replies.map((r) => r.id)])).toEqual([
      ["a", ["r1", "r2"]],
      ["b", []],
    ]);
  });
  it("reaction summaries keep a fixed order and mark mine", () => {
    const s = summarizeReactions(
      [
        { emoji: "🎉", memberId: "m1", name: "Ada" },
        { emoji: "👍", memberId: "m2", name: "Bea" },
        { emoji: "🎉", memberId: "m2", name: "Bea" },
      ],
      "m2",
    );
    expect(s).toEqual([
      { emoji: "👍", count: 1, mine: true, names: ["Bea"] },
      { emoji: "🎉", count: 2, mine: true, names: ["Ada", "Bea"] },
    ]);
  });
});
