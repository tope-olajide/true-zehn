import { readFileSync } from "node:fs";
import { join } from "node:path";

/** User guides in content/docs (Task 34b), read at build time; the pages are static. */
export const DOC_ORDER = [
  "getting-started",
  "morning-brief-and-check-ins",
  "activity-and-integrations",
  "goals",
  "library-and-memory",
  "ask-zehn-and-search",
  "recaps-and-insights",
  "collaboration-and-notifications",
  "api-mcp-and-cli",
  "security-and-admin",
  "faq",
] as const;

export type Doc = { slug: string; title: string; summary: string; body: string };

export function getDoc(slug: string): Doc | null {
  if (!(DOC_ORDER as readonly string[]).includes(slug)) return null;
  const raw = readFileSync(join(process.cwd(), "content", "docs", `${slug}.md`), "utf8").replace(/\r\n/g, "\n");
  const lines = raw.split("\n");
  const title = (lines.find((l) => l.startsWith("# ")) ?? slug).replace(/^#\s+/, "").trim();
  const rest = lines.slice(lines.findIndex((l) => l.startsWith("# ")) + 1).join("\n").trim();
  const summary = rest.split("\n\n")[0]?.replace(/[*`]/g, "").trim() ?? "";
  return { slug, title, summary, body: rest };
}

export const allDocs = (): Doc[] => DOC_ORDER.map((s) => getDoc(s)!).filter(Boolean);