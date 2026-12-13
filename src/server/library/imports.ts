/**
 * Importers for "Capture from anywhere" (FR-040), pure: browser bookmark HTML (Netscape format,
 * exported by Chrome, Edge, Firefox and Safari), CSV (Pocket, Instapaper, Raindrop or any sheet
 * with a URL column), OPML feed lists, and RSS or Atom feeds. Nothing here fetches anything.
 */
import { DOMParser } from "linkedom";
import { checkUrl } from "./fetch-safe";
import { parseTopics } from "./rules";

export type ImportRow = { url: string; title: string | null; topics: string[]; notes: string | null; completed: boolean; savedAt: Date | null };

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

const attr = (attrs: string, name: string): string | null => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs);
  return m ? decodeEntities(m[2] ?? m[3] ?? m[4] ?? "") : null;
};

/** Only http(s) links that pass the same address rules as saved links. */
export function validLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return checkUrl(raw).toString();
  } catch {
    return null;
  }
}

/** Netscape bookmark file: folders (H3) become topics; ADD_DATE and TAGS are kept. */
export function parseBookmarksHtml(html: string): { rows: ImportRow[]; invalid: number } {
  const rows: ImportRow[] = [];
  let invalid = 0;
  const folders: string[] = [];
  let pending: string | null = null;
  const re = /<(\/?)(h3|dl|a)\b([^>]*)>([^<]*)/gi;
  for (let m: RegExpExecArray | null; (m = re.exec(html)); ) {
    const [, close, tagRaw, attrs, text] = m;
    const tag = tagRaw.toLowerCase();
    if (tag === "h3" && !close) pending = decodeEntities(text.trim());
    else if (tag === "dl" && !close) {
      folders.push(pending ?? "");
      pending = null;
    } else if (tag === "dl" && close) folders.pop();
    else if (tag === "a" && !close) {
      const url = validLink(attr(attrs, "href"));
      if (!url) {
        invalid++;
        continue;
      }
      const added = Number(attr(attrs, "add_date"));
      const folderTopics = folders.filter((f) => f && !/^(bookmarks( bar| toolbar| menu)?|favorites( bar)?|other bookmarks|mobile bookmarks)$/i.test(f));
      rows.push({ url, title: decodeEntities(text.trim()).slice(0, 200) || null, topics: parseTopics([...folderTopics, attr(attrs, "tags") ?? ""].join(",")), notes: null, completed: false, savedAt: added > 0 ? new Date(added * 1000) : null });
    }
  }
  return { rows, invalid };
}

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsvTable(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      out.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    out.push(row);
  }
  return out.filter((r) => r.some((f) => f.trim() !== ""));
}

/** CSV with a header row. Recognises Pocket, Instapaper and Raindrop columns, or any url/title/tags/notes columns. */
export function parseCsvImport(text: string): { rows: ImportRow[]; invalid: number; error?: string } {
  const table = parseCsvTable(text);
  if (!table.length) return { rows: [], invalid: 0, error: "The file is empty." };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const iUrl = col("url", "link", "href", "address");
  if (iUrl < 0) return { rows: [], invalid: 0, error: "Add a header row with a URL column (url, link or href)." };
  const iTitle = col("title", "name");
  const iTags = col("tags", "tag", "labels", "topics");
  const iFolder = col("folder", "collection");
  const iNotes = col("notes", "note", "selection", "excerpt", "description", "highlights");
  const iStatus = col("status", "state");
  const iTime = col("time_added", "timestamp", "created", "date", "saved");
  const rows: ImportRow[] = [];
  let invalid = 0;
  for (const r of table.slice(1)) {
    const url = validLink(r[iUrl]?.trim());
    if (!url) {
      invalid++;
      continue;
    }
    const tags = [iTags >= 0 ? (r[iTags] ?? "").replace(/\|/g, ",") : "", iFolder >= 0 && !/^(unread|archive|starred)$/i.test(r[iFolder] ?? "") ? (r[iFolder] ?? "") : ""].join(",");
    const status = `${iStatus >= 0 ? r[iStatus] : ""} ${iFolder >= 0 ? r[iFolder] : ""}`.toLowerCase();
    const t = iTime >= 0 ? r[iTime]?.trim() : "";
    const when = t ? (/^\d{9,11}$/.test(t) ? new Date(Number(t) * 1000) : new Date(t)) : null;
    rows.push({
      url,
      title: iTitle >= 0 ? r[iTitle]?.trim().slice(0, 200) || null : null,
      topics: parseTopics(tags),
      notes: iNotes >= 0 ? r[iNotes]?.trim().slice(0, 5000) || null : null,
      completed: /\b(archive|archived|read|done|completed)\b/.test(status),
      savedAt: when && !Number.isNaN(when.getTime()) ? when : null,
    });
  }
  return { rows, invalid };
}

export type FeedRef = { url: string; title: string };

/** OPML outline list: every outline with an xmlUrl. */
export function parseOpml(xml: string): FeedRef[] {
  const out: FeedRef[] = [];
  for (const m of xml.matchAll(/<outline\b([^>]*)\/?>/gi)) {
    const url = validLink(attr(m[1], "xmlUrl"));
    if (url && !out.some((f) => f.url === url)) out.push({ url, title: (attr(m[1], "title") ?? attr(m[1], "text") ?? url).slice(0, 120) });
  }
  return out.slice(0, 100);
}

/** RSS 2.0 or Atom: newest items first, at most `limit`. */
export function parseFeed(xml: string, limit = 20): { title: string | null; rows: ImportRow[] } {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const text = (el: Element | null | undefined, sel: string) => el?.querySelector(sel)?.textContent?.trim() || null;
  const channel = doc.querySelector("channel") ?? doc.querySelector("feed");
  const items = [...doc.querySelectorAll("item"), ...doc.querySelectorAll("entry")];
  const rows: ImportRow[] = [];
  for (const it of items) {
    const atomLink = [...it.querySelectorAll("link")].find((l) => l.getAttribute("href") && (!l.getAttribute("rel") || l.getAttribute("rel") === "alternate"))?.getAttribute("href");
    const url = validLink(atomLink ?? text(it, "link") ?? text(it, "guid"));
    if (!url) continue;
    const date = text(it, "pubDate") ?? text(it, "published") ?? text(it, "updated");
    const when = date ? new Date(date) : null;
    const summary = text(it, "description") ?? text(it, "summary");
    rows.push({ url, title: text(it, "title")?.slice(0, 200) ?? null, topics: [], notes: summary ? summary.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 600) || null : null, completed: false, savedAt: when && !Number.isNaN(when.getTime()) ? when : null });
  }
  rows.sort((a, b) => (b.savedAt?.getTime() ?? 0) - (a.savedAt?.getTime() ?? 0));
  return { title: text(channel, "title"), rows: rows.slice(0, limit) };
}

// Capture tokens (browser extension) -------------------------------------------------------------

export const CAPTURE_PREFIX = "tzct_";
const CAPTURE_RE = /^tzct_[A-Za-z0-9_-]{43}$/;

export function parseCaptureBearer(header: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return m && CAPTURE_RE.test(m[1]) ? m[1].slice(CAPTURE_PREFIX.length) : null;
}

export type CaptureTokenRow = { scopes: string[]; expiresAt: Date; revokedAt: Date | null; memberStatus: string; memberType: string; disabledAt: Date | null };

/** Why a capture token can't be used, or null when it can. */
export function captureTokenProblem(row: CaptureTokenRow | null, now = new Date()): { status: 401 | 403; error: string } | null {
  if (!row) return { status: 401, error: "Unknown token. Create one in TrueZehn: Library → Capture and import." };
  if (row.revokedAt) return { status: 401, error: "This token was revoked." };
  if (row.expiresAt <= now) return { status: 401, error: "This token has expired. Create a new one." };
  if (!row.scopes.includes("library:write")) return { status: 403, error: "This token can't save to the Library." };
  if (row.memberType !== "human" || row.memberStatus !== "active" || row.disabledAt) return { status: 403, error: "This account can't save right now." };
  return null;
}
