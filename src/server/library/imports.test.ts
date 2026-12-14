import { describe, expect, it } from "vitest";
import { captureTokenProblem, decodeEntities, parseBookmarksHtml, parseCaptureBearer, parseCsvImport, parseCsvTable, parseFeed, parseOpml } from "./imports";

describe("@FR-040 bookmark HTML import", () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3 ADD_DATE="1">Bookmarks bar</H3>
  <DL><p>
    <DT><H3>Design &amp; UX</H3>
    <DL><p>
      <DT><A HREF="https://example.com/a?x=1&amp;y=2" ADD_DATE="1765000000" TAGS="ux,research">Article &quot;A&quot;</A>
      <DT><A HREF="javascript:alert(1)">Bad</A>
      <DT><A HREF="http://192.168.1.1/router">Router</A>
    </DL><p>
    <DT><A HREF="https://example.org/b">B</A>
  </DL><p>
</DL>`;
  it("keeps web links, decodes entities, turns folders and tags into topics, drops unsafe links", () => {
    const r = parseBookmarksHtml(html);
    expect(r.invalid).toBe(2);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ url: "https://example.com/a?x=1&y=2", title: 'Article "A"', topics: ["design & ux", "ux", "research"] });
    expect(r.rows[0].savedAt?.toISOString()).toBe(new Date(1765000000 * 1000).toISOString());
    expect(r.rows[1]).toMatchObject({ url: "https://example.org/b", topics: [] }); // "Bookmarks bar" isn't a topic
  });
  it("decodes numeric entities", () => {
    expect(decodeEntities("caf&#233; &#x2014; ok")).toBe("café — ok");
  });
});

describe("@FR-040 CSV import", () => {
  it("parses quoted fields with commas, quotes and newlines", () => {
    expect(parseCsvTable('a,b\n"x, y","he said ""hi""\nthere"\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"\nthere']]);
  });
  it("reads Pocket exports (tags with |, archive status, unix time)", () => {
    const r = parseCsvImport("title,url,time_added,tags,status\nGood read,https://example.com/p,1765000000,ai|product,archive\nBad,ftp://x.test,1,,unread\n");
    expect(r.invalid).toBe(1);
    expect(r.rows[0]).toMatchObject({ url: "https://example.com/p", title: "Good read", topics: ["ai", "product"], completed: true });
  });
  it("reads Instapaper exports (Folder, Selection)", () => {
    const r = parseCsvImport("URL,Title,Selection,Folder,Timestamp\nhttps://example.com/i,Insta,Quoted bit,Work,1765000000\n");
    expect(r.rows[0]).toMatchObject({ title: "Insta", notes: "Quoted bit", topics: ["work"], completed: false });
  });
  it("needs a URL column", () => {
    expect(parseCsvImport("name,notes\nx,y").error).toMatch(/URL column/);
    expect(parseCsvImport("").error).toMatch(/empty/);
  });
});

describe("@FR-040 OPML and feeds", () => {
  it("lists feeds from OPML", () => {
    const opml = `<opml version="2.0"><body><outline text="Tech"><outline type="rss" text="Blog A" xmlUrl="https://a.example/feed.xml"/><outline title="B" xmlUrl="https://b.example/rss"/><outline text="Local" xmlUrl="http://localhost/feed"/></outline></body></opml>`;
    expect(parseOpml(opml)).toEqual([
      { url: "https://a.example/feed.xml", title: "Blog A" },
      { url: "https://b.example/rss", title: "B" },
    ]);
  });
  it("parses RSS newest first", () => {
    const rss = `<?xml version="1.0"?><rss><channel><title>Blog</title><item><title>Old</title><link>https://a.example/old</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item><item><title>New</title><link>https://a.example/new</link><pubDate>Wed, 10 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Hello &lt;b&gt;there&lt;/b&gt;&lt;/p&gt;</description></item></channel></rss>`;
    const f = parseFeed(rss);
    expect(f.title).toBe("Blog");
    expect(f.rows.map((r) => r.title)).toEqual(["New", "Old"]);
    expect(f.rows[0].notes).toBe("Hello there");
  });
  it("parses Atom links", () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom blog</title><entry><title>Post</title><link rel="alternate" href="https://b.example/post"/><updated>2026-12-11T00:00:00Z</updated></entry></feed>`;
    expect(parseFeed(atom).rows[0]).toMatchObject({ url: "https://b.example/post", title: "Post" });
  });
});

describe("@FR-040 extension authentication (capture tokens)", () => {
  const good = { scopes: ["library:write"], expiresAt: new Date(Date.now() + 86_400_000), revokedAt: null, memberStatus: "active", memberType: "human", disabledAt: null };
  it("accepts only well-formed tzct_ bearer tokens", () => {
    const secret = "a".repeat(43);
    expect(parseCaptureBearer(`Bearer tzct_${secret}`)).toBe(secret);
    expect(parseCaptureBearer(`Bearer tzat_${secret}`)).toBeNull(); // agent tokens can't capture
    expect(parseCaptureBearer(`tzct_${secret}`)).toBeNull();
    expect(parseCaptureBearer("Bearer tzct_short")).toBeNull();
    expect(parseCaptureBearer(null)).toBeNull();
  });
  it("rejects unknown, revoked, expired, wrong-scope tokens and disabled or agent accounts", () => {
    expect(captureTokenProblem(good)).toBeNull();
    expect(captureTokenProblem(null)?.status).toBe(401);
    expect(captureTokenProblem({ ...good, revokedAt: new Date() })?.error).toMatch(/revoked/);
    expect(captureTokenProblem({ ...good, expiresAt: new Date(Date.now() - 1) })?.error).toMatch(/expired/);
    expect(captureTokenProblem({ ...good, scopes: ["checkins:write"] })?.status).toBe(403);
    expect(captureTokenProblem({ ...good, memberType: "agent" })?.status).toBe(403);
    expect(captureTokenProblem({ ...good, memberStatus: "disabled" })?.status).toBe(403);
    expect(captureTokenProblem({ ...good, disabledAt: new Date() })?.status).toBe(403);
  });
});
