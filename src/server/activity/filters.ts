/**
 * Activity filters (FR-027): parsed from and written back to the URL, so filters survive
 * navigation into a record and back, and saved views are just stored query strings. Pure.
 */
export const KINDS = ["shipped", "progress", "decision", "blocker", "plan", "action"] as const;
export const VIEWS = ["all", "mine", "teams"] as const;
export const ORIGINS = ["any", "human", "automated"] as const;
export const ACTORS = ["any", "human", "agent"] as const;

export type ActivityFilters = {
  view: (typeof VIEWS)[number];
  from: string | null; // YYYY-MM-DD inclusive
  to: string | null; // YYYY-MM-DD inclusive
  team: string | null;
  person: string | null;
  project: string | null;
  kind: (typeof KINDS)[number] | null;
  source: string | null;
  origin: (typeof ORIGINS)[number];
  actor: (typeof ACTORS)[number];
};

export const EMPTY_FILTERS: ActivityFilters = { view: "all", from: null, to: null, team: null, person: null, project: null, kind: null, source: null, origin: "any", actor: "any" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCE = /^[a-z][a-z0-9_-]{1,30}$/;

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function get(p: Params, k: string): string | undefined {
  if (p instanceof URLSearchParams) return p.get(k) ?? undefined;
  const v = p[k];
  return Array.isArray(v) ? v[0] : v;
}

function pick<T extends readonly string[]>(v: string | undefined, allowed: T, fallback: T[number]): T[number] {
  return v && (allowed as readonly string[]).includes(v) ? (v as T[number]) : fallback;
}

/** Anything invalid is dropped rather than rejected, so a mangled URL still shows a useful feed. */
export function parseFilters(p: Params): ActivityFilters {
  const id = (k: string) => {
    const v = get(p, k);
    return v && UUID.test(v) ? v : null;
  };
  const day = (k: string) => {
    const v = get(p, k);
    return v && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
  };
  let from = day("from");
  let to = day("to");
  if (from && to && from > to) [from, to] = [to, from];
  const kind = get(p, "kind");
  const source = get(p, "source");
  return {
    view: pick(get(p, "view"), VIEWS, "all"),
    from,
    to,
    team: id("team"),
    person: id("person"),
    project: id("project"),
    kind: kind && (KINDS as readonly string[]).includes(kind) ? (kind as ActivityFilters["kind"]) : null,
    source: source && SOURCE.test(source) ? source : null,
    origin: pick(get(p, "origin"), ORIGINS, "any"),
    actor: pick(get(p, "actor"), ACTORS, "any"),
  };
}

/** Canonical query string (stable key order, defaults omitted). */
export function toQuery(f: ActivityFilters): string {
  const q = new URLSearchParams();
  if (f.view !== "all") q.set("view", f.view);
  for (const k of ["from", "to", "team", "person", "project", "kind", "source"] as const) if (f[k]) q.set(k, f[k] as string);
  if (f.origin !== "any") q.set("origin", f.origin);
  if (f.actor !== "any") q.set("actor", f.actor);
  return q.toString();
}

export function isFiltered(f: ActivityFilters): boolean {
  return toQuery(f) !== "";
}

/** UTC bounds for a local date range in a zone, as [fromInclusive, toExclusive]. */
export function dateBounds(f: Pick<ActivityFilters, "from" | "to">, toUtcMidnight: (iso: string) => Date): { gte: Date | null; lt: Date | null } {
  const next = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  return { gte: f.from ? toUtcMidnight(f.from) : null, lt: f.to ? toUtcMidnight(next(f.to)) : null };
}

/** Keyset cursor "<iso>_<uuid>" for stable paging by (occurred_at desc, id desc). */
export function encodeCursor(at: Date, id: string): string {
  return `${at.toISOString()}_${id}`;
}

export function decodeCursor(c: string | undefined | null): { at: Date; id: string } | null {
  if (!c) return null;
  const i = c.lastIndexOf("_");
  const at = new Date(c.slice(0, i));
  const id = c.slice(i + 1);
  return Number.isNaN(at.getTime()) || !UUID.test(id) ? null : { at, id };
}

/** Groups items (already newest first) by local day label. */
export function groupByDay<T>(items: T[], dayOf: (t: T) => string): { day: string; items: T[] }[] {
  const out: { day: string; items: T[] }[] = [];
  for (const it of items) {
    const d = dayOf(it);
    const last = out[out.length - 1];
    if (last && last.day === d) last.items.push(it);
    else out.push({ day: d, items: [it] });
  }
  return out;
}
