import { describe, expect, it } from "vitest";
import { draftUser, fallbackDraft, highlightPacket, highlightsUser, parseDraft, parseHighlights } from "./ai";

const src = { id: "ck1", name: "Ada", progress: "Shipped login", plan: "Docs", blockers: ["Need keys"], learning: null, answers: [] };

describe("@FR-021 team AI context never contains private fields", () => {
  it("packet has no reflection or energy keys, by construction", () => {
    const p = highlightPacket([{ ...src, ...({ reflection: "secret", energy: 1 } as object) } as typeof src]);
    const text = highlightsUser("Web", p);
    expect(text).not.toContain("secret");
    expect(text).not.toMatch(/energy|reflection/);
  });
});

describe("@FR-096 Team highlights validation", () => {
  const p = highlightPacket([src, { ...src, id: "ck2", name: "Bea" }]);
  it("maps refs to check-in ids", () => {
    expect(parseHighlights('{"points":[{"text":"Login shipped","refs":["C1","C2"]}]}', p)).toEqual({ ok: true, points: [{ text: "Login shipped", checkinIds: ["ck1", "ck2"] }] });
  });
  it("rejects unknown refs", () => {
    expect(parseHighlights('{"points":[{"text":"Invented","refs":["C7"]}]}', p).ok).toBe(false);
  });
});

describe("@FR-019 draft from my work", () => {
  it("parses AI drafts and falls back to a plain list", () => {
    expect(parseDraft('{"progress":"Did A","plan":"B"}')).toEqual({ progress: "Did A", plan: "B" });
    expect(parseDraft("nope")).toBeNull();
    expect(fallbackDraft([{ kind: "shipped", title: "A" }, { kind: "plan", title: "B" }])).toEqual({ progress: "- A", plan: "- B" });
    expect(draftUser([{ kind: "shipped", title: "A" }])).toMatch(/^<work>/);
  });
});
