/**
 * Library rules (pure): type guessing, topics, visibility, rules-based summaries, the key-idea
 * quote check, and reading-goal streaks. Unit-tested.
 */
import type { KeyIdea, LearningStatus, LearningType } from "../db/schema/library";

export const TYPE_LABELS: Record<LearningType, string> = { article: "Article", book: "Book", pdf: "PDF", paper: "Paper", newsletter: "Newsletter", video: "Video", course: "Course", podcast: "Podcast", documentation: "Documentation", note: "Note" };
export const STATUS_LABELS: Record<LearningStatus, string> = { inbox: "Inbox", reading: "Reading", completed: "Completed" };

export const CONTENT_MAX = 200_000;

export function guessType(url: string | null, contentType = ""): LearningType {
  if (contentType.includes("pdf") || (url && /\.pdf(\?|#|$)/i.test(url))) return "pdf";
  if (!url) return "note";
  const host = (() => {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)vimeo\.com$/.test(host)) return "video";
  if (/(^|\.)arxiv\.org$|(^|\.)acm\.org$|(^|\.)ieee\.org$|(^|\.)semanticscholar\.org$/.test(host)) return "paper";
  if (/(^|\.)substack\.com$|(^|\.)beehiiv\.com$|(^|\.)buttondown\.email$/.test(host)) return "newsletter";
  if (/(^|\.)podcasts\.apple\.com$|(^|\.)open\.spotify\.com$|(^|\.)overcast\.fm$/.test(host)) return "podcast";
  if (/(^|\.)coursera\.org$|(^|\.)udemy\.com$|(^|\.)edx\.org$/.test(host)) return "course";
  if (/^docs\.|developer\.|(^|\.)readthedocs\.io$|(^|\.)mdn\.|developer\.mozilla\.org$/.test(host)) return "documentation";
  return "article";
}

/** "AI, Product design , ai" → ["ai", "product design"]: lower-case, trimmed, unique, at most 8. */
export function parseTopics(raw: string): string[] {
  const out: string[] = [];
  for (const t of raw.split(/[,;\n]/)) {
    const v = t.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, " ").slice(0, 32);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= 8) break;
  }
  return out;
}

export function wordCount(text: string): number {
  return (text.match(/\S+/g) ?? []).length;
}

export function readingMinutes(words: number | null): number | null {
  return words ? Math.max(1, Math.round(words / 230)) : null;
}

export type ItemAccess = { ownerMemberId: string; visibility: "private" | "team" | "workspace"; teamId: string | null };

/** Private: owner only. Team: the team. Workspace: everyone. */
export function canSeeItem(viewer: { memberId: string; teamIds: Set<string> }, item: ItemAccess): boolean {
  if (item.ownerMemberId === viewer.memberId) return true;
  if (item.visibility === "workspace") return true;
  return item.visibility === "team" && item.teamId !== null && viewer.teamIds.has(item.teamId);
}

/** Rules-based summary when AI isn't used: the first sentences, up to about 400 characters. */
export function rulesSummary(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const sentences = clean.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [clean];
  let out = "";
  for (const s of sentences) {
    if ((out + s).length > 400 && out) break;
    out += s;
  }
  return out.trim().slice(0, 600);
}

const norm = (s: string) => s.toLowerCase().replace(/[“”"‘’'`]/g, "").replace(/\s+/g, " ").trim();

/**
 * Key-idea evidence check: each idea carries a short quote that must appear in the source text
 * (case, quotes and spacing ignored). Any idea whose quote isn't found rejects the whole answer.
 */
export function checkKeyIdeas(ideas: KeyIdea[], source: string): boolean {
  const hay = norm(source);
  return ideas.every((k) => !k.quote || (k.quote.length >= 8 && hay.includes(norm(k.quote))));
}

// Reading goals and streaks ------------------------------------------------------------------

const DAY = 86_400_000;

/** Monday-based week key (YYYY-MM-DD of the Monday) or YYYY-MM for months, in UTC. */
export function periodKey(d: Date, period: "week" | "month"): string {
  if (period === "month") return d.toISOString().slice(0, 7);
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day * DAY).toISOString().slice(0, 10);
}

function previousKey(key: string, period: "week" | "month"): string {
  if (period === "month") {
    const [y, m] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  }
  return new Date(Date.parse(`${key}T00:00:00Z`) - 7 * DAY).toISOString().slice(0, 10);
}

/**
 * Progress this period plus streaks of periods that met the target. The current period never
 * breaks a streak while it's still running (non-punishing): it only adds once it's met.
 */
export function readingProgress(completedAt: Date[], goal: { period: "week" | "month"; target: number }, now: Date) {
  const counts = new Map<string, number>();
  for (const d of completedAt) counts.set(periodKey(d, goal.period), (counts.get(periodKey(d, goal.period)) ?? 0) + 1);
  const met = (k: string) => (counts.get(k) ?? 0) >= goal.target;
  const thisKey = periodKey(now, goal.period);
  const done = counts.get(thisKey) ?? 0;
  let current = 0;
  let k = met(thisKey) ? thisKey : previousKey(thisKey, goal.period);
  while (met(k) && current < 520) {
    current++;
    k = previousKey(k, goal.period);
  }
  const keys = [...counts.keys()].filter(met).sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const key of keys) {
    run = prev && previousKey(key, goal.period) === prev ? run + 1 : 1;
    best = Math.max(best, run);
    prev = key;
  }
  return { done, target: goal.target, metThisPeriod: done >= goal.target, current, best: Math.max(best, current) };
}
