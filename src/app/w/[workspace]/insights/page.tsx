import { BookmarkIcon, FlagIcon, InfoIcon, SigmaIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeleteOp, MarkerForm, MetricForm, SaveViewForm } from "@/components/insights/insight-forms";
import { TrendChart } from "@/components/insights/trend-chart";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can } from "@/server/authz/policy";
import { actorToday } from "@/server/checkins/service";
import { activityKindLabel, compare, DEFINITIONS, filtersQuery, MARKER_CAVEAT, parseInsightFilters, periodLabel, type Dimension, type InsightFilters } from "@/server/insights/rules";
import { computeInsights, insightFilterOptions, listInsightViews, listMarkers } from "@/server/insights/service";
import type { Actor } from "@/server/workspaces/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Insights" };

const sel = "h-9 rounded-md border bg-transparent px-2 text-sm";

function drill(slug: string, actor: Actor, f: InsightFilters, key: Dimension): string {
  const q = new URLSearchParams({ from: f.period.from, to: f.period.to });
  if (f.team) q.set("team", f.team);
  if (f.project) q.set("project", f.project);
  if (f.mine) q.set("person", actor.memberId);
  const act = (extra: Record<string, string>) => `/w/${slug}/activity?${new URLSearchParams({ ...Object.fromEntries(q), ...extra })}`;
  switch (key) {
    case "delivery":
      return act({ kind: "shipped" });
    case "blockers":
    case "collaboration":
      return act({ kind: "blocker" });
    case "decisions":
      return act({ kind: "decision" });
    case "agents":
      return act({ actor: "agent" });
    case "balance":
      return act({});
    case "goals":
      return `/w/${slug}/goals`;
    case "rhythm":
      return `/w/${slug}/check-ins/team`;
    case "learning":
      return `/w/${slug}/library`;
  }
}

async function Insights({ params, searchParams }: { params: PageProps<"/w/[workspace]/insights">["params"]; searchParams: PageProps<"/w/[workspace]/insights">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const { today } = await actorToday(actor);
  const f = parseInsightFilters(sp, today, workspace.weekStart);
  const [data, opts, views, allMarkers] = await Promise.all([computeInsights(actor, f), insightFilterOptions(actor), listInsightViews(actor), listMarkers(actor)]);
  const canWrite = can(actor.role, "content.write");
  const isAdmin = actor.role === "owner" || actor.role === "admin";
  const query = filtersQuery(f);
  const myTeams = opts.teams.filter((t) => opts.myTeamIds.includes(t.id));
  const markers = data.markers.map((m) => ({ id: m.id, title: m.title, onDate: m.onDate }));
  const scope = f.mine ? "Only your own records, including private ones. Nobody else sees this view." : "Records you can see. Team and workspace totals only: Insights never ranks or compares people.";

  return (
    <>
      <PageHeader title="Insights" description="How work is moving over time: delivery, goals, blockers, rhythm, learning and more, each compared with the previous period and defined in plain words." />

      <form method="get" className="flex flex-col gap-3 rounded-lg border p-4" aria-label="Filters">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <label className="flex flex-col gap-1 text-xs font-medium">
            Period
            <select name="period" defaultValue={f.period.kind} className={sel}>
              <option value="week">This week</option>
              <option value="month">This month</option>
              <option value="quarter">This quarter</option>
              <option value="ytd">Year to date</option>
              <option value="year">This year</option>
              <option value="custom">Custom dates</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            From (custom)
            <input type="date" name="from" defaultValue={f.period.from} className={sel} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            To (custom)
            <input type="date" name="to" defaultValue={f.period.to} className={sel} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            Team
            <select name="team" defaultValue={f.team ?? ""} className={sel}>
              <option value="">All teams</option>
              {opts.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            Project
            <select name="project" defaultValue={f.project ?? ""} className={sel}>
              <option value="">All projects</option>
              {opts.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            Topic
            <input type="text" name="topic" defaultValue={f.topic ?? ""} placeholder="postgres" maxLength={40} className={sel} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="mine" value="1" defaultChecked={f.mine} className="size-4" />
            My insights (only my records)
          </label>
          <Button type="submit" size="sm">
            Apply
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href={`/w/${slug}/insights`}>Reset</Link>
          </Button>
          <span className="text-xs text-muted-foreground">Project applies to Activity, Library and Memory; topic to Library and Memory.</span>
        </div>
      </form>

      {views.length ? (
        <nav aria-label="Saved views" className="flex flex-wrap items-center gap-2">
          <BookmarkIcon className="size-4 text-muted-foreground" aria-hidden />
          {views.map((v) => (
            <span key={v.id} className="flex items-center rounded-full border pl-3 text-sm">
              <Link href={`/w/${slug}/insights?${v.query}`} aria-current={v.query === query ? "page" : undefined} className="underline-offset-4 hover:underline aria-[current=page]:font-medium">
                {v.name}
              </Link>
              <DeleteOp slug={slug} op="view.delete" id={v.id} label={`Delete view ${v.name}`} />
            </span>
          ))}
        </nav>
      ) : null}

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          <strong className="font-medium text-foreground">{periodLabel(f.period)}</strong> ({f.period.from} to {f.period.to}). {scope} A count of records is not a measure of value.
        </span>
      </p>

      <section aria-label="Insight cards" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.cards.map((c) => {
          const d = DEFINITIONS[c.key as Dimension];
          const change = compare(c.value, c.previous);
          return (
            <article key={c.key} aria-labelledby={`ins-${c.key}`} className="flex flex-col gap-3 rounded-lg border p-4">
              <header className="flex items-baseline justify-between gap-2">
                <h2 id={`ins-${c.key}`} className="font-semibold">
                  {d.title}
                </h2>
                <Link href={drill(slug, actor, f, c.key as Dimension)} className="text-xs underline-offset-4 hover:underline">
                  See the records<span className="sr-only"> for {d.title}</span>
                </Link>
              </header>
              <div>
                <p className="font-serif text-4xl leading-none tabular-nums">{c.value ?? "–"}</p>
                <p className="text-sm">{d.measure}</p>
                {change ? <p className="text-xs text-muted-foreground">{change}</p> : null}
              </div>
              {c.lines.length ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  {c.lines.map((l) => (
                    <div key={l.label} className="contents">
                      <dt className="text-muted-foreground">{l.label}</dt>
                      <dd className="text-right tabular-nums">{l.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {c.share?.length ? (
                <ul className="flex flex-col gap-1 text-sm" aria-label="Share by category">
                  {c.share.map((s) => (
                    <li key={s.label} className="flex items-center gap-2">
                      <span className="w-20 shrink-0">{activityKindLabel(s.label)}</span>
                      <span className="h-2 flex-1 rounded-full bg-muted" aria-hidden>
                        <span className="block h-2 rounded-full bg-primary/70" style={{ width: `${s.percent}%` }} />
                      </span>
                      <span className="w-16 text-right tabular-nums">
                        {s.percent}% ({s.value})
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <TrendChart title={d.title} series={c.series} buckets={data.buckets} markers={markers} />
              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground underline-offset-4 hover:underline">How this was counted</summary>
                <p className="mt-1 text-muted-foreground">{d.definition}</p>
              </details>
            </article>
          );
        })}
      </section>

      {markers.length ? (
        <Alert>
          <FlagIcon />
          <AlertDescription>
            Dashed lines mark: {data.markers.map((m) => `${m.title} (${m.onDate}${m.teamName ? `, ${m.teamName}` : ""})`).join("; ")}. {MARKER_CAVEAT}
          </AlertDescription>
        </Alert>
      ) : null}

      <SectionCard title="Custom metrics" icon={SigmaIcon} description="Your own counts of Activity, with the same comparison and drill-down. Each person sees what they can see.">
        <div className="flex flex-col gap-4">
          {data.custom.length ? (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.custom.map((m) => {
                const q = new URLSearchParams({ from: f.period.from, to: f.period.to });
                if (m.kind) q.set("kind", m.kind);
                if (m.source) q.set("source", m.source);
                if (m.projectId ?? f.project) q.set("project", (m.projectId ?? f.project)!);
                if (m.actorType !== "any") q.set("actor", m.actorType);
                if (f.team) q.set("team", f.team);
                if (f.mine) q.set("person", actor.memberId);
                const change = compare(m.value, m.previous);
                return (
                  <li key={m.id} className="flex flex-col gap-1 rounded-lg border p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{m.name}</p>
                      <div className="flex items-center gap-1">
                        {m.visibility === "workspace" ? <Badge variant="muted">Everyone</Badge> : null}
                        {m.canDelete ? <DeleteOp slug={slug} op="metric.delete" id={m.id} label={`Delete metric ${m.name}`} /> : null}
                      </div>
                    </div>
                    <p className="font-serif text-3xl leading-none tabular-nums">{m.value}</p>
                    {change ? <p className="text-xs text-muted-foreground">{change}</p> : null}
                    <p className="text-xs text-muted-foreground">{m.definition}</p>
                    <Link href={`/w/${slug}/activity?${q}`} className="text-xs underline-offset-4 hover:underline">
                      See the records<span className="sr-only"> for {m.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No custom metrics yet.</p>
          )}
          {canWrite ? <MetricForm slug={slug} projects={opts.projects} canShare={isAdmin} /> : null}
        </div>
      </SectionCard>

      <SectionCard title="Experiment markers" icon={FlagIcon} description="Mark when you changed how you work, so you can look at what happened before and after. A marker isn't proof of cause.">
        <div className="flex flex-col gap-4">
          {allMarkers.length ? (
            <ul className="flex flex-col divide-y">
              {allMarkers.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="tabular-nums text-muted-foreground">{m.onDate}</span>
                  <span className="font-medium">{m.title}</span>
                  <Badge variant="muted">{m.teamName ?? "Workspace"}</Badge>
                  {m.note ? <span className="text-muted-foreground">{m.note}</span> : null}
                  {m.createdByMemberId === actor.memberId || isAdmin ? <DeleteOp slug={slug} op="marker.delete" id={m.id} label={`Remove marker ${m.title}`} /> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No markers yet.</p>
          )}
          {canWrite ? <MarkerForm slug={slug} teams={myTeams} today={today} /> : null}
        </div>
      </SectionCard>

      <SaveViewForm slug={slug} query={query} />
    </>
  );
}

export default function InsightsPage(props: PageProps<"/w/[workspace]/insights">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Insights params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
