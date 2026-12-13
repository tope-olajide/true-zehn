/**
 * A small, safe Markdown subset for goal updates (FR-097): headings, lists, quotes, code, bold,
 * italic, links, images and bare URLs. It parses to plain data that React renders as elements, so
 * no HTML from the text ever reaches the page. Links must be http(s) or same-site paths; images
 * must be uploaded to TrueZehn (/api/goal-images/...).
 */
export type Inline =
  | { t: "text"; v: string }
  | { t: "b"; c: Inline[] }
  | { t: "i"; c: Inline[] }
  | { t: "code"; v: string }
  | { t: "a"; href: string; c: Inline[] }
  | { t: "img"; src: string; alt: string };

export type Block =
  | { t: "h"; level: 2 | 3 | 4; c: Inline[] }
  | { t: "p"; c: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "quote"; c: Inline[] }
  | { t: "pre"; v: string };

export const IMAGE_PATH = /^\/api\/goal-images\/[0-9a-f-]{36}$/;

export function safeHref(raw: string): string | null {
  const v = raw.trim();
  if (v.startsWith("/") && !v.startsWith("//")) return v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const URL_RE = /https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/y;

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ t: "text", v: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    let m: RegExpExecArray | null;
    if (rest.startsWith("`") && (m = /^`([^`]+)`/.exec(rest))) {
      flush();
      out.push({ t: "code", v: m[1] });
      i += m[0].length;
      continue;
    }
    if (rest.startsWith("![") && (m = /^!\[([^\]]{0,200})\]\(([^)\s]+)\)/.exec(rest))) {
      flush();
      if (IMAGE_PATH.test(m[2])) out.push({ t: "img", src: m[2], alt: m[1] });
      else buf += m[1];
      i += m[0].length;
      continue;
    }
    if (rest.startsWith("[") && (m = /^\[([^\]]{1,300})\]\(([^)\s]+)\)/.exec(rest))) {
      flush();
      const href = safeHref(m[2]);
      const c = depth < 3 ? parseInline(m[1], depth + 1) : [{ t: "text" as const, v: m[1] }];
      out.push(href ? { t: "a", href, c } : { t: "text", v: m[1] });
      i += m[0].length;
      continue;
    }
    if (depth < 3 && (m = /^\*\*([^*]+?)\*\*/.exec(rest) ?? /^__([^_]+?)__/.exec(rest))) {
      flush();
      out.push({ t: "b", c: parseInline(m[1], depth + 1) });
      i += m[0].length;
      continue;
    }
    if (depth < 3 && (m = /^\*([^*\s][^*]*?)\*/.exec(rest) ?? (/[\s(]$|^$/.test(s.slice(0, i)) ? /^_([^_\s][^_]*?)_(?![A-Za-z0-9])/.exec(rest) : null))) {
      flush();
      out.push({ t: "i", c: parseInline(m[1], depth + 1) });
      i += m[0].length;
      continue;
    }
    if (rest.startsWith("http")) {
      URL_RE.lastIndex = 0;
      const u = URL_RE.exec(rest);
      if (u && u.index === 0) {
        flush();
        out.push({ t: "a", href: u[0], c: [{ t: "text", v: u[0] }] });
        i += u[0].length;
        continue;
      }
    }
    buf += s[i];
    i++;
  }
  flush();
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").slice(0, 20_000).split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (para.length) blocks.push({ t: "p", c: parseInline(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) {
      endPara();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      blocks.push({ t: "pre", v: body.join("\n") });
      continue;
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(line);
    if (h) {
      endPara();
      blocks.push({ t: "h", level: (h[1].length + 1) as 2 | 3 | 4, c: parseInline(h[2]) });
      continue;
    }
    const li = /^\s*([-*]|\d+[.)])\s+(.+)$/.exec(line);
    if (li) {
      endPara();
      const kind = /\d/.test(li[1]) ? "ol" : "ul";
      const last = blocks[blocks.length - 1];
      if (last && last.t === kind) last.items.push(parseInline(li[2]));
      else blocks.push({ t: kind, items: [parseInline(li[2])] });
      continue;
    }
    const q = /^>\s?(.*)$/.exec(line);
    if (q) {
      endPara();
      const last = blocks[blocks.length - 1];
      if (last && last.t === "quote") last.c.push({ t: "text", v: " " }, ...parseInline(q[1]));
      else blocks.push({ t: "quote", c: parseInline(q[1]) });
      continue;
    }
    if (!line.trim()) {
      endPara();
      continue;
    }
    para.push(line.trim());
  }
  endPara();
  return blocks;
}

/** Plain text (for notifications, AI packets and search): Markdown syntax removed. */
export function markdownToText(src: string): string {
  const inline = (c: Inline[]): string => c.map((n) => (n.t === "text" || n.t === "code" ? n.v : n.t === "img" ? (n.alt ? `[image: ${n.alt}]` : "[image]") : inline(n.c))).join("");
  return parseMarkdown(src)
    .map((b) => (b.t === "pre" ? b.v : "items" in b ? b.items.map((it) => `- ${inline(it)}`).join("\n") : inline(b.c)))
    .join("\n")
    .trim();
}
