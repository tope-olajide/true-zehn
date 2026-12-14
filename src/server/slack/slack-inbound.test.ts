import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fromIssue, fromWebhook, verifyLinearSignature } from "../linear/normalize";
import { answerMessage, checkinModal, isSlackResponseUrl, parseCheckinSubmission, parseCommand, parseUpdateSubmission, updateModal, verifySlackSignature } from "./rules";

const sign = (secret: string, ts: string, body: string) => `v0=${createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
const val = (v: string) => ({ v: { value: v } });
const sel = (v: string) => ({ v: { selected_option: { value: v } } });

describe("@FR-029 @FR-105 Slack requests are signed", () => {
  const now = 1_765_600_000_000;
  const ts = String(now / 1000);
  it("accepts Slack's signature and rejects tampering, other secrets and replays", () => {
    const body = "team_id=T123&user_id=U456&text=checkin";
    expect(verifySlackSignature("s3cret", ts, body, sign("s3cret", ts, body), now)).toBe(true);
    expect(verifySlackSignature("s3cret", ts, `${body}x`, sign("s3cret", ts, body), now)).toBe(false);
    expect(verifySlackSignature("other", ts, body, sign("s3cret", ts, body), now)).toBe(false);
    expect(verifySlackSignature("s3cret", ts, body, sign("s3cret", ts, body), now + 6 * 60_000)).toBe(false);
    expect(verifySlackSignature("s3cret", null, body, sign("s3cret", ts, body), now)).toBe(false);
  });
  it("only posts answers back to Slack's own reply URLs", () => {
    expect(isSlackResponseUrl("https://hooks.slack.com/commands/T1/123/abc")).toBe(true);
    expect(isSlackResponseUrl("https://evil.example/hooks.slack.com/commands/x")).toBe(false);
  });
});

describe("@FR-029 @FR-105 /truezehn commands and modals", () => {
  it("parses checkin, update, ask, and bare questions", () => {
    expect(parseCommand("checkin")).toEqual({ cmd: "checkin", rest: "" });
    expect(parseCommand("update  Mobile launch")).toEqual({ cmd: "update", rest: "Mobile launch" });
    expect(parseCommand("ask what did we decide about search?")).toEqual({ cmd: "ask", rest: "what did we decide about search?" });
    expect(parseCommand("what did we decide about search?")).toEqual({ cmd: "ask", rest: "what did we decide about search?" });
    expect(parseCommand("")).toEqual({ cmd: "help", rest: "" });
  });

  it("check-in modal: prefilled, team choice, Slack's length limits", () => {
    const m = checkinModal([{ id: "t1", name: "Platform" }], "2026-12-16", { teamId: "t1", progress: "Shipped", plan: null, blockers: null, visibility: "team" }, '{"ws":"w"}');
    expect(m.callback_id).toBe("tz_checkin");
    const json = JSON.stringify(m);
    expect(json).toContain('"initial_value":"Shipped"');
    expect(json).toContain('"value":"t1"');
    expect(m.title.text.length).toBeLessThanOrEqual(24);
  });

  it("check-in submission needs something; blockers are one per line", () => {
    expect(parseCheckinSubmission({}).ok).toBe(false);
    const r = parseCheckinSubmission({ progress: val("Shipped billing"), plan: val(""), blockers: val("- Waiting on API key\n\n• Review"), team: sel("none"), visibility: sel("workspace") });
    expect(r).toEqual({ ok: true, value: { progress: "Shipped billing", plan: null, blockers: ["Waiting on API key", "Review"], teamId: null, visibility: "workspace" } });
  });

  it("goal update submission validates status, progress, confidence and text", () => {
    const g = "11111111-1111-1111-1111-111111111111";
    expect(parseUpdateSubmission({ goal: sel(g), status: sel("at_risk"), progress: val("60%"), confidence: val("7"), body: val("Import done") })).toEqual({ ok: true, value: { goalId: g, status: "at_risk", progress: 60, confidence: 7, body: "Import done" } });
    const bad = parseUpdateSubmission({ goal: sel("x"), status: sel("great"), progress: val("150"), confidence: val("0"), body: val("") });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["body", "confidence", "goal", "progress", "status"]);
    expect(JSON.stringify(updateModal([{ id: g, name: "x".repeat(200), status: "on_track" }], "{}"))).not.toContain("x".repeat(76));
  });

  it("answers are ephemeral and list the cited sources as links", () => {
    const msg = answerMessage("why postgres?", { status: "answered", text: "Because of indexing [S1].", refs: ["S1"] }, [{ ref: "S1", title: "Chose Postgres", href: "/w/acme/memory/1" }, { ref: "S2", title: "Other", href: "/w/acme/x" }], "https://tz.example");
    expect(msg.response_type).toBe("ephemeral");
    const json = JSON.stringify(msg);
    expect(json).toContain("<https://tz.example/w/acme/memory/1|Chose Postgres> [S1]");
    expect(json).not.toContain("Other");
  });
});

describe("@FR-028 Linear normalization and signatures", () => {
  const issue = { id: "iss-1", identifier: "ENG-12", title: "Fix login", url: "https://linear.app/acme/issue/ENG-12", completedAt: "2026-12-10T10:00:00Z", state: { type: "completed" }, assignee: { id: "u1", name: "Ada", email: "Ada@Example.com" }, team: { name: "Eng" } };
  it("a completed issue becomes one Progress record with a stable key", () => {
    const a = fromIssue(issue)!;
    expect(a).toMatchObject({ key: "linear:issue:iss-1:completed", kind: "progress", title: "Completed ENG-12: Fix login", userId: "u1", url: issue.url });
    expect(a.metadata).toMatchObject({ linearUserId: "u1", linearEmail: "ada@example.com", identifier: "ENG-12", linearTeam: "Eng" });
    expect(fromIssue({ ...issue, completedAt: null })).toBeNull();
    expect(fromIssue({ ...issue, canceledAt: "2026-12-10T11:00:00Z" })).toBeNull();
    expect(fromIssue({ ...issue, state: { type: "started" } })).toBeNull();
    expect(fromIssue({ ...issue, url: "https://evil.example/x" })?.url).toBeNull();
  });
  it("webhooks: only issue updates that complete the issue; assigneeId fallback", () => {
    expect(fromWebhook({ type: "Issue", action: "update", data: { ...issue, assignee: null, assigneeId: "u9" } })[0].userId).toBe("u9");
    expect(fromWebhook({ type: "Comment", action: "create", data: issue })).toEqual([]);
    expect(fromWebhook({ type: "Issue", action: "remove", data: issue })).toEqual([]);
  });
  it("Linear-Signature is a hex HMAC of the raw body, within a minute", () => {
    const body = '{"type":"Issue"}';
    const sig = createHmac("sha256", "whsec").update(body).digest("hex");
    const now = 1_765_600_000_000;
    expect(verifyLinearSignature("whsec", body, sig, now - 10_000, now)).toBe(true);
    expect(verifyLinearSignature("whsec", body, sig, now - 120_000, now)).toBe(false);
    expect(verifyLinearSignature("whsec", `${body} `, sig, now, now)).toBe(false);
    expect(verifyLinearSignature("whsec", body, "nothex", now, now)).toBe(false);
  });
});
