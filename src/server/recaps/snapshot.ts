/**
 * Recap snapshot (FR-058, FR-059, FR-062), pure: the one export model behind the share page,
 * story mode, PDF and the social card, so every exported number is the stored metric value.
 * Evidence is reduced to titles the creator could see; no record ids or links leave the app.
 */
import type { EvidenceRef, RecapChapter, RecapMetric, RecapMoment, RecapPeriod } from "../db/schema/recaps";
import { change, periodLabel } from "./rules";

export const MOMENT_LABEL: Record<RecapMoment["kind"], string> = { shipped: "Shipped", decision: "Decision", goal_done: "Goal reached", goal_update: "Goal update", learning: "Learned", blocker_resolved: "Blocker cleared", memory: "Memory" };

export type SnapshotNumber = { key: string; label: string; value: number; previous: number | null; change: string | null; definition: string };
export type SnapshotChapter = { title: string; text: string; author: "ai" | "rules"; evidence: string[] };
export type SnapshotMoment = { date: string; kind: string; title: string };

export type RecapSnapshot = {
  v: 1;
  title: string;
  kind: "recap" | "contribution";
  status: "ready" | "insufficient";
  period: { label: string; from: string; to: string };
  workspace: string;
  author: string;
  generatedAt: string;
  sharedAt: string | null;
  model: string | null;
  numbers: SnapshotNumber[];
  chapters: SnapshotChapter[];
  moments: SnapshotMoment[];
  reflection: string | null;
};

type RecapLike = {
  title: string;
  kind: "recap" | "contribution";
  status: "ready" | "insufficient";
  period: RecapPeriod;
  metrics: RecapMetric[];
  moments: RecapMoment[];
  chapters: RecapChapter[];
  reflection: string | null;
  model: string | null;
  generatedAt: Date | string;
};

const key = (e: EvidenceRef) => `${e.type}:${e.id}`;
const isoTime = (d: Date | string) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());

export function toSnapshot(r: RecapLike, titles: Map<string, string>, meta: { workspace: string; author: string; sharedAt?: Date | null }): RecapSnapshot {
  return {
    v: 1,
    title: r.title,
    kind: r.kind,
    status: r.status,
    period: { label: periodLabel(r.period), from: r.period.from, to: r.period.to },
    workspace: meta.workspace,
    author: meta.author,
    generatedAt: isoTime(r.generatedAt),
    sharedAt: meta.sharedAt ? isoTime(meta.sharedAt) : null,
    model: r.model,
    numbers: r.metrics.map((m) => ({ key: m.key, label: m.label, value: m.value, previous: m.previous, change: change(m), definition: m.definition })),
    chapters: r.chapters.map((c) => ({ title: c.title, text: c.text, author: c.author, evidence: c.evidence.map((e) => titles.get(key(e))).filter((t): t is string => Boolean(t)) })),
    moments: r.moments.map((m) => ({ date: m.date, kind: MOMENT_LABEL[m.kind], title: m.title })),
    reflection: r.reflection,
  };
}

/** Story mode slides, in reading order. Numbers are grouped four to a slide. */
export type StorySlide =
  | { type: "cover"; title: string; subtitle: string }
  | { type: "numbers"; title: string; numbers: SnapshotNumber[] }
  | { type: "chapter"; title: string; chapter: SnapshotChapter }
  | { type: "moments"; title: string; moments: SnapshotMoment[] }
  | { type: "reflection"; title: string; text: string }
  | { type: "end"; title: string; text: string };

export function storySlides(s: RecapSnapshot): StorySlide[] {
  const slides: StorySlide[] = [{ type: "cover", title: s.title, subtitle: `${s.period.label} · ${s.period.from} to ${s.period.to}` }];
  for (let i = 0; i < s.numbers.length; i += 4) slides.push({ type: "numbers", title: i ? "By the numbers (continued)" : "By the numbers", numbers: s.numbers.slice(i, i + 4) });
  for (const c of s.chapters) slides.push({ type: "chapter", title: c.title, chapter: c });
  if (s.moments.length) slides.push({ type: "moments", title: "Moments", moments: s.moments.slice(0, 12) });
  if (s.reflection) slides.push({ type: "reflection", title: "Reflection", text: s.reflection });
  slides.push({
    type: "end",
    title: "That's the story",
    text: s.status === "insufficient" ? "Not enough happened in this period to tell a story. The numbers above are still counted from records." : "Numbers are counted from TrueZehn records. Chapters marked AI interpretation may only use those numbers and moments. The reflection is written by a person.",
  });
  return slides;
}

/** A safe download name from a recap title. */
export const fileName = (title: string) => title.replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "recap";
