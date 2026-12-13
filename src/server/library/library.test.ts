import { describe, expect, it } from "vitest";
import { parseSummary } from "./ai";
import { extractHtml } from "./extract";
import { checkUrl, fetchSafe, FetchBlocked, isPublicAddress, MAX_BYTES, resolvePublic } from "./fetch-safe";
import { canSeeItem, checkKeyIdeas, guessType, parseTopics, periodKey, readingProgress, rulesSummary } from "./rules";

describe("@FR-032 SSRF guard for saved links", () => {
  it("blocks private, loopback, link-local (metadata), CGNAT, multicast and mapped addresses", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
      expect(isPublicAddress(a), a).toBe(false);
    }
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
    expect(isPublicAddress("not-an-ip")).toBe(false);
  });
  it("rejects bad schemes, credentials, odd ports and local names before any lookup", () => {
    for (const u of ["ftp://example.com/a", "file:///etc/passwd", "javascript:alert(1)", "http://user:pw@example.com", "http://example.com:8080/", "https://example.com:22/", "http://localhost/", "http://foo.internal/", "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest/meta-data/", "nonsense"]) {
      expect(() => checkUrl(u), u).toThrow(FetchBlocked);
    }
    expect(checkUrl("https://example.com/a?b=1").hostname).toBe("example.com");
    expect(checkUrl("http://example.com:80/").protocol).toBe("http:");
  });
  it("rejects a hostname if any DNS answer is private (rebinding-style mixed answers)", async () => {
    await expect(resolvePublic("evil.test", async () => [{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.5", family: 4 }])).rejects.toThrow(/private or local/);
    await expect(resolvePublic("gone.test", async () => [])).rejects.toThrow(/couldn't be found/);
    await expect(resolvePublic("ok.test", async () => [{ address: "93.184.216.34", family: 4 }])).resolves.toEqual({ address: "93.184.216.34", family: 4 });
  });
  it("fetchSafe never connects to a name that resolves to a private address", async () => {
    await expect(fetchSafe("http://internal.example/", async () => [{ address: "192.168.0.10", family: 4 }])).rejects.toThrow(FetchBlocked);
    await expect(fetchSafe("http://metadata.example/", async () => [{ address: "169.254.169.254", family: 4 }])).rejects.toThrow(FetchBlocked);
  });
  it("redirect targets go through the same check", () => {
    expect(() => checkUrl(new URL("http://169.254.169.254/latest", "https://example.com/start").toString())).toThrow(FetchBlocked);
    expect(() => checkUrl(new URL("//localhost/x", "https://example.com/start").toString())).toThrow(FetchBlocked);
  });
  it("caps bodies at 2 MB", () => {
    expect(MAX_BYTES).toBe(2 * 1024 * 1024);
  });
});

describe("@FR-033 @FR-037 types and topics", () => {
  it("guesses types from links", () => {
    expect(guessType("https://www.youtube.com/watch?v=1")).toBe("video");
    expect(guessType("https://arxiv.org/abs/1234")).toBe("paper");
    expect(guessType("https://x.substack.com/p/a")).toBe("newsletter");
    expect(guessType("https://example.com/report.pdf")).toBe("pdf");
    expect(guessType("https://developer.mozilla.org/en-US/docs/Web")).toBe("documentation");
    expect(guessType("https://blog.example.com/post")).toBe("article");
    expect(guessType(null)).toBe("note");
    expect(guessType("https://example.com/x", "application/pdf")).toBe("pdf");
  });
  it("normalises topics", () => {
    expect(parseTopics("AI, Product  design , ai; #onboarding")).toEqual(["ai", "product design", "onboarding"]);
    expect(parseTopics("a,b,c,d,e,f,g,h,i,j")).toHaveLength(8);
  });
});

describe("@FR-072 @FR-039 private items stay private", () => {
  const viewer = { memberId: "me", teamIds: new Set(["t1"]) };
  it("private: owner only; team: that team; workspace: everyone", () => {
    expect(canSeeItem(viewer, { ownerMemberId: "other", visibility: "private", teamId: "t1" })).toBe(false);
    expect(canSeeItem(viewer, { ownerMemberId: "me", visibility: "private", teamId: null })).toBe(true);
    expect(canSeeItem(viewer, { ownerMemberId: "other", visibility: "team", teamId: "t1" })).toBe(true);
    expect(canSeeItem(viewer, { ownerMemberId: "other", visibility: "team", teamId: "t2" })).toBe(false);
    expect(canSeeItem(viewer, { ownerMemberId: "other", visibility: "workspace", teamId: null })).toBe(true);
  });
});

describe("@FR-034 @FR-035 summaries", () => {
  const source = "Onboarding works best when new teammates ship something small in their first week. Pairing on a real task builds context faster than reading documents. Checklists help, but people remember stories.";
  it("rules summary takes opening sentences", () => {
    expect(rulesSummary(source)).toContain("Onboarding works best");
    expect(rulesSummary("")).toBe("");
  });
  it("key ideas must quote the text", () => {
    expect(checkKeyIdeas([{ idea: "Ship early", quote: "ship something small in their first week" }], source)).toBe(true);
    expect(checkKeyIdeas([{ idea: "Ship early", quote: "“Ship  SOMETHING small in their first week”" }], source)).toBe(true);
    expect(checkKeyIdeas([{ idea: "Invented", quote: "hire only senior engineers always" }], source)).toBe(false);
  });
  it("parseSummary rejects invented quotes and bad shapes", () => {
    const good = JSON.stringify({ summary: "Onboarding is faster when people ship early and pair.", keyIdeas: [{ idea: "Pair on real work", quote: "Pairing on a real task builds context" }] });
    expect(parseSummary(good, source).ok).toBe(true);
    const bad = JSON.stringify({ summary: "Onboarding is faster when people ship early and pair.", keyIdeas: [{ idea: "Made up", quote: "this sentence is not in the text at all" }] });
    expect(parseSummary(bad, source).ok).toBe(false);
    expect(parseSummary("nope", source).ok).toBe(false);
  });
});

describe("@FR-032 readable text extraction", () => {
  it("pulls title, site and text without running scripts", () => {
    const html = `<html><head><title>Fallback</title><meta property="og:site_name" content="Example Blog"><script>window.x=1</script></head><body><nav>Menu</nav><article><h1>Shipping small</h1><p>${"Teams that ship small changes learn faster than teams that batch. ".repeat(12)}</p><p>Second paragraph about feedback loops and why they matter for onboarding.</p></article></body></html>`;
    const ex = extractHtml(html, "https://blog.example.com/post");
    expect(ex.title).toMatch(/Shipping small|Fallback/);
    expect(ex.siteName).toBe("Example Blog");
    expect(ex.text).toContain("Teams that ship small changes");
    expect(ex.text).not.toContain("window.x");
    expect(ex.words).toBeGreaterThan(50);
  });
});

describe("@FR-039 reading goals and optional streaks", () => {
  it("week keys start on Monday", () => {
    expect(periodKey(new Date("2026-12-13T10:00:00Z"), "week")).toBe("2026-12-07"); // Sunday → Monday before
    expect(periodKey(new Date("2026-12-14T00:00:00Z"), "week")).toBe("2026-12-14");
    expect(periodKey(new Date("2026-12-14T00:00:00Z"), "month")).toBe("2026-12");
  });
  it("counts this period; an unfinished current week never breaks the streak", () => {
    const now = new Date("2026-12-16T12:00:00Z"); // Wed of week 2026-12-14
    const done = [new Date("2026-12-01T09:00:00Z"), new Date("2026-12-08T09:00:00Z"), new Date("2026-11-17T09:00:00Z")];
    const p = readingProgress(done, { period: "week", target: 1 }, now);
    expect(p.done).toBe(0);
    expect(p.current).toBe(2); // weeks of Dec 7 and Nov 30; this week still open
    expect(p.best).toBe(2);
    const p2 = readingProgress([...done, new Date("2026-12-15T09:00:00Z")], { period: "week", target: 1 }, now);
    expect(p2).toMatchObject({ done: 1, metThisPeriod: true, current: 3, best: 3 });
  });
  it("best survives a broken run", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    const done = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-12-14"].map((d) => new Date(`${d}T09:00:00Z`));
    const p = readingProgress(done, { period: "week", target: 1 }, now);
    expect(p.current).toBe(0);
    expect(p.best).toBe(3);
  });
});
