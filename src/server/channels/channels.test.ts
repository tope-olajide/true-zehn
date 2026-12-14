import { describe, expect, it } from "vitest";
import { digestMessage, emailMessage, escapeHtml, slackMessage, teamsMessage } from "./messages";
import { BACKOFF_MS, classify, describe as reasonFor, MAX_ATTEMPTS, nextStep } from "./retry";
import { isEmail, normalizeCode, parseSender, resendApiKey, slackMemberId, teamsWebhookUrl } from "./validate";
import { isSlackWebhookUrl } from "./providers";

const msg = { title: "Ada is waiting on you", body: "Review <the> API & docs", url: "https://truezehn.netlify.app/w/acme/activity/1", lines: ["Point one", "<b>two</b>"], footer: "Change your preferences" };

describe("@FR-085 Teams webhook URL validation", () => {
  it("accepts Workflows hosts", () => {
    expect(teamsWebhookUrl("https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?api-version=2016-06-01&sig=x").ok).toBe(true);
    expect(teamsWebhookUrl("https://default1234.ab.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/abc/triggers/manual/paths/invoke").ok).toBe(true);
  });
  it("rejects everything else, including internal addresses and retired connectors", () => {
    for (const bad of ["", "http://prod-1.westus.logic.azure.com/workflows/a", "https://169.254.169.254/latest", "https://localhost/x", "https://evil.com/logic.azure.com", "https://logic.azure.com.evil.com/x", "https://u:p@prod.logic.azure.com/x", "https://prod.logic.azure.com:8443/x", "not a url"]) {
      expect(teamsWebhookUrl(bad).ok, bad).toBe(false);
    }
    const legacy = teamsWebhookUrl("https://acme.webhook.office.com/webhookb2/abc");
    expect(legacy.ok).toBe(false);
    if (!legacy.ok) expect(legacy.error).toMatch(/retired/);
  });
});

describe("@FR-085 other channel inputs", () => {
  it("Slack member IDs", () => {
    expect(slackMemberId(" u04abcde12 ")).toEqual({ ok: true, value: "U04ABCDE12" });
    expect(slackMemberId("@ada").ok).toBe(false);
    expect(slackMemberId("C04ABCDE12").ok).toBe(false); // a channel, not a person
  });
  it("Slack webhook URLs from OAuth must be hooks.slack.com", () => {
    expect(isSlackWebhookUrl("https://hooks.slack.com/services/T0/B0/xyz")).toBe(true);
    expect(isSlackWebhookUrl("https://hooks.slack.com.evil.com/services/x")).toBe(false);
    expect(isSlackWebhookUrl(undefined)).toBe(false);
  });
  it("sender, email, key and code formats", () => {
    expect(parseSender("TrueZehn <Notifications@Mail.TheAtomicShift.com>")).toEqual({ ok: true, value: { name: "TrueZehn", address: "notifications@mail.theatomicshift.com", formatted: "TrueZehn <notifications@mail.theatomicshift.com>" } });
    expect(parseSender("notifications@mail.example.com").ok).toBe(true);
    expect(parseSender("TrueZehn").ok).toBe(false);
    expect(isEmail("u-abc@accounts.invalid")).toBe(false);
    expect(resendApiKey("re_123456789012345678").ok).toBe(true);
    expect(resendApiKey("sk_live_x").ok).toBe(false);
    expect(normalizeCode(" 123 456 ")).toBe("123456");
    expect(normalizeCode("12345")).toBeNull();
  });
});

describe("@FR-015 @FR-085 message builders", () => {
  it("email escapes HTML and carries the link, lines and footer", () => {
    const e = emailMessage(msg);
    expect(e.subject).toBe("Ada is waiting on you");
    expect(e.html).toContain("Review &lt;the&gt; API &amp; docs");
    expect(e.html).toContain("&lt;b&gt;two&lt;/b&gt;");
    expect(e.html).not.toContain("<b>two</b>");
    expect(e.html).toContain('href="https://truezehn.netlify.app/w/acme/activity/1"');
    expect(e.text).toContain("- Point one");
    expect(e.text).toContain("Open in TrueZehn: https://truezehn.netlify.app/w/acme/activity/1");
    expect(e.text).toContain("Change your preferences");
  });
  it("never links to non-http URLs", () => {
    expect(emailMessage({ ...msg, url: "javascript:alert(1)" }).html).toContain('href="about:blank"');
    expect(escapeHtml(`"'`)).toBe("&quot;&#39;");
  });
  it("Slack uses blocks with escaped mrkdwn and a button", () => {
    const s = slackMessage(msg);
    const section = s.blocks[0] as { text: { text: string } };
    expect(section.text.text).toContain("*Ada is waiting on you*");
    expect(section.text.text).toContain("Review &lt;the&gt; API &amp; docs");
    expect(JSON.stringify(s.blocks[1])).toContain(msg.url);
    expect(s.text).toBe("Ada is waiting on you: Review <the> API & docs");
    expect(s.unfurl_links).toBe(false);
  });
  it("Teams gets an Adaptive Card attachment with an Open URL action", () => {
    const t = teamsMessage(msg);
    expect(t.type).toBe("message");
    expect(t.attachments[0].contentType).toBe("application/vnd.microsoft.card.adaptive");
    const card = t.attachments[0].content;
    expect(card.type).toBe("AdaptiveCard");
    expect(card.actions[0]).toEqual({ type: "Action.OpenUrl", title: "Open in TrueZehn", url: msg.url });
    expect(card.body).toHaveLength(1 + 1 + 2 + 1);
  });
  it("digests count and cap their items", () => {
    const d = digestMessage(Array.from({ length: 15 }, (_, i) => ({ title: `T${i}`, body: i === 0 ? "b" : null })), "https://x.test/n", "f");
    expect(d.title).toBe("Your TrueZehn digest: 15 updates");
    expect(d.lines).toHaveLength(13);
    expect(d.lines?.[0]).toBe("T0: b");
    expect(d.lines?.[12]).toBe("and 3 more");
  });
});

describe("@FR-086 @FR-088 retries and disconnects", () => {
  it("classifies HTTP and Slack answers", () => {
    expect(classify("teams", 202)).toBe("ok");
    expect(classify("email", 200)).toBe("ok");
    expect(classify("slack", 200, null)).toBe("ok");
    expect(classify("slack", 200, "ratelimited")).toBe("retry");
    expect(classify("slack", 200, "token_revoked")).toBe("disconnected");
    expect(classify("slack", 404, "no_service")).toBe("disconnected");
    expect(classify("slack", 200, "invalid_blocks")).toBe("permanent");
    expect(classify("email", 0)).toBe("retry");
    expect(classify("email", 429)).toBe("retry");
    expect(classify("teams", 503)).toBe("retry");
    expect(classify("teams", 404)).toBe("disconnected");
    expect(classify("email", 422)).toBe("permanent");
  });
  it("backs off, then gives up after 4 attempts", () => {
    expect(nextStep(0, "ok")).toEqual({ status: "sent", attempts: 1, delayMs: null });
    expect(nextStep(0, "retry")).toEqual({ status: "queued", attempts: 1, delayMs: BACKOFF_MS[0] });
    expect(nextStep(1, "retry").delayMs).toBe(BACKOFF_MS[1]);
    expect(nextStep(2, "retry").delayMs).toBe(BACKOFF_MS[2]);
    expect(nextStep(MAX_ATTEMPTS - 1, "retry")).toEqual({ status: "dead", attempts: MAX_ATTEMPTS, delayMs: null });
    expect(nextStep(0, "disconnected")).toEqual({ status: "failed", attempts: 1, delayMs: null });
    expect(nextStep(0, "permanent").status).toBe("failed");
  });
  it("explains failures in plain language", () => {
    expect(reasonFor("teams", "disconnected", 404, null)).toMatch(/workflow is off or was deleted/);
    expect(reasonFor("email", "retry", 0, null)).toBe("Email didn't answer in time.");
    expect(reasonFor("slack", "ok", 200, null)).toBeNull();
  });
});
