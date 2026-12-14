import { ActivityIcon, BookmarkIcon, FilterIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SavedViews } from "@/components/activity/saved-views";
import { Timeline, type TimelineItem } from "@/components/activity/timeline";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { activitySources, listActivity, listSavedViews } from "@/server/activity/feed";
import { ACTORS, decodeCursor, encodeCursor, groupByDay, isFiltered, KINDS, ORIGINS, parseFilters, toQuery, type ActivityFilters } from "@/server/activity/filters";
import { KIND_LABELS } from "@/server/activity/schema";
import { listProjects, myTeams } from "@/server/activity/service";
import { actorToday } from "@/server/checkins/service";
import { listMembers } from "@/server/members/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Activity" };

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

function Select({ name, label, value, options }: { name: string; label: string; value: string | null; options: [string, string][] }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium">
      {label}
      <select name={name} defaultValue={value ?? ""} className={selectClass}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

async function Activity({ params, searchParams }: { params: PageProps<"/w/[workspace]/activity">["params"]; searchParams: PageProps<"/w/[workspace]/activity">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const f = parseFilters(sp);
  const cursor = decodeCursor(typeof sp.cursor === "string" ? sp.cursor : null);
  const { tz } = await actorToday(actor);
  const [feed, teams, members, projects, sources, views] = await Promise.all([listActivity(actor, f, cursor, tz), myTeams(actor), listMembers(actor), listProjects(actor), activitySources(actor), listSavedViews(actor)]);
  const dates = { format: workspace.dateFormat, timeZone: tz };
  const query = toQuery(f);
  const base = `/w/${slug}/activity`;
  const viewHref = (v: ActivityFilters["view"]) => {
    const q = toQuery({ ...f, view: v });
    return q ? `${base}?${q}` : base;
  };
  const items: TimelineItem[] = feed.items.map((a) => ({
    id: a.id,
    kind: a.kind,
    title: a.title,
    actorName: a.actorMemberId === actor.memberId ? "You" : a.actorName,
    isAgent: a.actorType === "agent",
    teamName: a.teamName,
    projectName: a.projectName,
    source: a.source,
    visibility: a.visibility,
    url: a.url,
    time: formatDate(a.occurredAt, dates.format, tz, { withTime: true }).split(" ").pop() ?? "",
    iso: a.occurredAt.toISOString(),
    resolved: Boolean(a.resolvedAt),
  }));
  const groups = groupByDay(items, (i) => formatDate(i.iso, dates.format, tz));
  const last = feed.items[feed.items.length - 1];
  const moreHref = feed.hasMore && last ? `${base}?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(query)), cursor: encodeCursor(last.occurredAt, last.id) })}` : null;
  const showMore = Boolean(f.source || f.origin !== "any" || f.actor !== "any");

  return (
    <>
      <PageHeader title="Activity" description="Everything you can see, newest first. Filters stay in the address, so you can share or save them." />
      <nav aria-label="Activity views" className="flex flex-wrap gap-1">
        {(
          [
            ["all", "All"],
            ["mine", "Mine"],
            ["teams", "My teams"],
          ] as const
        ).map(([v, l]) => (
          <Button key={v} asChild size="sm" variant={f.view === v ? "secondary" : "ghost"}>
            <Link href={viewHref(v)} aria-current={f.view === v ? "page" : undefined}>
              {l}
            </Link>
          </Button>
        ))}
        <Button asChild size="sm" variant="ghost">
          <Link href={`/w/${slug}/projects`}>Projects</Link>
        </Button>
      </nav>

      <SectionCard title="Filters" icon={FilterIcon}>
        <form method="get" action={base} className="flex flex-col gap-3">
          {f.view !== "all" ? <input type="hidden" name="view" value={f.view} /> : null}
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <label className="flex flex-col gap-1 text-xs font-medium">
              From
              <input type="date" name="from" defaultValue={f.from ?? ""} className={selectClass} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium">
              To
              <input type="date" name="to" defaultValue={f.to ?? ""} className={selectClass} />
            </label>
            <Select name="team" label="Team" value={f.team} options={[["", "Any team"], ...teams.map((t) => [t.id, t.name] as [string, string])]} />
            <Select name="person" label="Person" value={f.person} options={[["", "Anyone"], ...members.filter((m) => m.status === "active").map((m) => [m.memberId, m.name] as [string, string])]} />
            <Select name="project" label="Project" value={f.project} options={[["", "Any project"], ...projects.map((p) => [p.id, p.name] as [string, string])]} />
            <Select name="kind" label="Category" value={f.kind} options={[["", "Any category"], ...KINDS.map((k) => [k, KIND_LABELS[k]] as [string, string])]} />
          </div>
          <details open={showMore} className="group">
            <summary className="cursor-pointer text-sm text-muted-foreground select-none">More filters</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Select name="source" label="Source" value={f.source} options={[["", "Any source"], ...sources.map((s) => [s, s === "manual" ? "Logged by hand" : s === "checkin" ? "Check-ins" : s] as [string, string])]} />
              <Select name="origin" label="Automated or human" value={f.origin} options={ORIGINS.map((o) => [o, o === "any" ? "Both" : o === "human" ? "Human-entered" : "Automated"] as [string, string])} />
              <Select name="actor" label="Agent or human" value={f.actor} options={ACTORS.map((a) => [a, a === "any" ? "Both" : a === "human" ? "People" : "Agents"] as [string, string])} />
            </div>
          </details>
          <div className="flex gap-2">
            <Button type="submit" size="sm">
              Apply filters
            </Button>
            {isFiltered(f) ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={base}>Clear</Link>
              </Button>
            ) : null}
          </div>
        </form>
      </SectionCard>

      <SectionCard title="Saved views" icon={BookmarkIcon}>
        <SavedViews slug={slug} views={views} currentQuery={query} />
      </SectionCard>

      {items.length ? (
        <div className="flex flex-col gap-4">
          <Timeline groups={groups} slug={slug} dates={dates} />
          <div className="flex gap-2">
            {cursor ? (
              <Button asChild variant="ghost" size="sm">
                <Link href={query ? `${base}?${query}` : base}>Back to newest</Link>
              </Button>
            ) : null}
            {moreHref ? (
              <Button asChild variant="outline" size="sm">
                <Link href={moreHref}>Older activity</Link>
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <EmptyState icon={ActivityIcon} title={isFiltered(f) ? "Nothing matches these filters" : "No activity yet"} description={isFiltered(f) ? "Try a wider date range or clear a filter." : "Log work, check in, or connect a source, and it shows up here."} />
      )}
    </>
  );
}

export default function ActivityPage(props: PageProps<"/w/[workspace]/activity">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Activity params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
