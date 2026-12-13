import { describe, expect, it } from "vitest";
import { fallbackDraft, journalPacket, keywordSuggestions, linksUser, parseDraft, parseLinks, parseStory, rulesStory, safeForGoal, type PacketGoal, type PacketWork } from "./ai";

const goal: PacketGoal = { title: "Make onboarding effortless", description: "New teammates set up in a day", status: "on_track", progress: 40, confidence: 7, progressMode: "manual", startValue: null, currentValue: null, targetValue: null, unit: null, startDate: "2026-12-01", dueDate: "2027-03-01", teamId: "t1", visibility: "team" };
const w = (id: string, o: Partial<PacketWork> = {}): PacketWork => ({ id, kind: "shipped", title: `Work ${id}`, who: "Ada", when: new Date("2026-12-10"), visibility: "team", teamId: "t1", ...o });

describe("@FR-046 @FR-047 goal packets only hold what every viewer may see", () => {
  it("safeForGoal: private never; team only for same-team team goals; workspace always", () => {
    expect(safeForGoal(goal, { visibility: "private", teamId: "t1" })).toBe(false);
    expect(safeForGoal(goal, { visibility: "team", teamId: "t1" })).toBe(true);
    expect(safeForGoal(goal, { visibility: "team", teamId: "t2" })).toBe(false);
    expect(safeForGoal({ ...goal, visibility: "workspace" }, { visibility: "team", teamId: "t1" })).toBe(false);
    expect(safeForGoal({ ...goal, visibility: "workspace" }, { visibility: "workspace", teamId: null })).toBe(true);
  });
  it("journalPacket drops unsafe work and uses short refs, never ids", () => {
    const p = journalPacket(goal, [{ id: "u-1", body: "Shipped invites", status: "on_track", progress: 40, confidence: 7, who: "Ada", when: new Date("2026-12-09") }], [w("a-1"), w("a-2", { visibility: "private" }), w("a-3", { teamId: "t9" })], [{ id: "m-1", title: "Beta", dueOn: null, done: true }]);
    expect(p.data.work.map((x) => x.ref)).toEqual(["W1"]);
    expect(p.refs.get("W1")).toEqual({ type: "activity", id: "a-1" });
    expect(JSON.stringify(p.data)).not.toContain('"id"');
    expect(p.refs.get("U1")?.id).toBe("u-1");
    expect(p.refs.get("M1")?.id).toBe("m-1");
  });
});

describe("@FR-097 draftGoalUpdate validation", () => {
  const p = journalPacket(goal, [], [w("a-1")], []);
  const link = (t: { id: string }) => `/w/acme/activity/${t.id}`;
  it("accepts a valid draft and turns inline refs into links", () => {
    const r = parseDraft(JSON.stringify({ body: "Shipped the flow [W1]. Next: docs.", status: "on_track", confidence: 8, progress: 55, refs: ["W1"] }), p, link);
    expect(r.ok && r.value.body).toBe("Shipped the flow [W1](/w/acme/activity/a-1). Next: docs.");
    expect(r.ok && r.value.confidence).toBe(8);
  });
  it("rejects unknown refs, inline or listed, and bad shapes", () => {
    expect(parseDraft(JSON.stringify({ body: "Shipped [W7] today, really.", status: "on_track", confidence: 8, refs: [] }), p, link).ok).toBe(false);
    expect(parseDraft(JSON.stringify({ body: "Shipped it, really well.", status: "on_track", confidence: 8, refs: ["U3"] }), p, link).ok).toBe(false);
    expect(parseDraft(JSON.stringify({ body: "Shipped it, really well.", status: "great", confidence: 8 }), p, link).ok).toBe(false);
    expect(parseDraft("not json", p, link).ok).toBe(false);
  });
  it("fallback lists only safe work since the last update", () => {
    const d = fallbackDraft(goal, [w("a-1", { title: "Old", when: new Date("2026-12-01") }), w("a-2", { title: "New" }), w("a-3", { title: "Secret", visibility: "private" })], [{ id: "m", title: "Beta", dueOn: "2027-01-10", done: false }], new Date("2026-12-05"), (id) => `/x/${id}`);
    expect(d.body).toContain("[New](/x/a-2)");
    expect(d.body).not.toContain("Old");
    expect(d.body).not.toContain("Secret");
    expect(d.body).toContain("**Next**: Beta (due 2027-01-10)");
  });
});

describe("@FR-046 Goal Journal story validation", () => {
  const p = journalPacket(goal, [{ id: "u-1", body: "Started", status: "on_track", progress: 10, confidence: 6, who: "Ada", when: new Date("2026-12-02") }], [w("a-1")], []);
  it("maps refs to typed evidence and strips ref tokens from text", () => {
    const r = parseStory(JSON.stringify({ headline: "Onboarding got faster", paragraphs: [{ text: "It started small [U1] and shipped [W1].", refs: ["U1", "W1"] }] }), p);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.paragraphs[0].evidence).toEqual([{ type: "update", id: "u-1" }, { type: "activity", id: "a-1" }]);
      expect(r.value.paragraphs[0].text).toBe("It started small and shipped.");
    }
  });
  it("rejects a paragraph citing nothing or an unknown record", () => {
    expect(parseStory(JSON.stringify({ headline: "Onboarding got faster", paragraphs: [{ text: "Something happened here.", refs: [] }] }), p).ok).toBe(false);
    expect(parseStory(JSON.stringify({ headline: "Onboarding got faster", paragraphs: [{ text: "Something happened here.", refs: ["W2"] }] }), p).ok).toBe(false);
  });
  it("rules summary counts from the journal", () => {
    const s = rulesStory(goal, [{ id: "u1", body: "", status: "on_track", progress: 10, confidence: 5, who: "A", when: new Date("2026-12-01") }, { id: "u2", body: "", status: "at_risk", progress: 30, confidence: 3, who: "A", when: new Date("2026-12-08") }], [w("a", { kind: "decision" })], [{ id: "m", title: "x", dueOn: null, done: true }]);
    expect(s[0]).toBe("2 updates from 2026-12-01 to 2026-12-08. Progress went from 10% to 30%; the latest status is at risk.");
    expect(s).toContain("Confidence moved from 5/10 to 3/10.");
    expect(s).toContain("1 linked item of work, including 1 decision.");
    expect(s).toContain("1 of 1 milestones done.");
  });
});

describe("@FR-047 link suggestions are validated and never auto-confirmed", () => {
  const cands = [{ id: "a-1", kind: "shipped", title: "Onboarding checklist shipped", when: new Date("2026-12-10") }, { id: "a-2", kind: "progress", title: "Billing refactor", when: new Date("2026-12-11") }];
  it("refs map to candidates; unknown refs reject", () => {
    const { byRef, prompt } = linksUser(goal, cands);
    expect(prompt).not.toContain("a-1");
    expect(parseLinks(JSON.stringify({ suggestions: [{ ref: "A1", reason: "About onboarding" }] }), byRef)).toEqual({ ok: true, value: [{ id: "a-1", reason: "About onboarding" }] });
    expect(parseLinks(JSON.stringify({ suggestions: [{ ref: "A9", reason: "Made up" }] }), byRef).ok).toBe(false);
  });
  it("keyword fallback matches shared meaningful words only", () => {
    const s = keywordSuggestions(goal, cands);
    expect(s.map((x) => x.id)).toEqual(["a-1"]);
    expect(s[0].reason).toMatch(/onboard/);
  });
});
