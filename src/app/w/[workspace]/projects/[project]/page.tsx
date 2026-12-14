import { ActivityIcon, SettingsIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditProjectForm } from "@/components/activity/project-forms";
import { Timeline, type TimelineItem } from "@/components/activity/timeline";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { listActivity, listProjectsWithStats } from "@/server/activity/feed";
import { EMPTY_FILTERS, groupByDay } from "@/server/activity/filters";
import { actorToday } from "@/server/checkins/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Project" };

async function Project({ params }: { params: PageProps<"/w/[workspace]/projects/[project]">["params"] }) {
  const { workspace: slug, project: pslug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const project = (await listProjectsWithStats(actor)).find((p) => p.slug === pslug);
  if (!project) notFound();
  const { tz } = await actorToday(actor);
  const feed = await listActivity(actor, { ...EMPTY_FILTERS, project: project.id }, null, tz);
  const dates = { format: workspace.dateFormat, timeZone: tz };
  const items: TimelineItem[] = feed.items.map((a) => ({
    id: a.id,
    kind: a.kind,
    title: a.title,
    actorName: a.actorMemberId === actor.memberId ? "You" : a.actorName,
    isAgent: a.actorType === "agent",
    teamName: a.teamName,
    projectName: null,
    source: a.source,
    visibility: a.visibility,
    url: a.url,
    time: formatDate(a.occurredAt, dates.format, tz, { withTime: true }).split(" ").pop() ?? "",
    iso: a.occurredAt.toISOString(),
    resolved: Boolean(a.resolvedAt),
  }));
  const counts = { shipped: feed.items.filter((a) => a.kind === "shipped").length, decisions: feed.items.filter((a) => a.kind === "decision").length, blockers: feed.items.filter((a) => a.kind === "blocker" && !a.resolvedAt).length };

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/w/${slug}/projects`}>Projects</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{project.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {project.name}
            {project.status === "archived" ? <Badge variant="muted">Archived</Badge> : null}
          </span>
        }
        description={project.description ?? (project.teamName ? `A ${project.teamName} project.` : "A workspace project.")}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={`/w/${slug}/activity?project=${project.id}`}>Filter in Activity</Link>
          </Button>
        }
      />
      <dl className="grid grid-cols-3 gap-3 sm:max-w-md">
        {(
          [
            ["Shipped", counts.shipped],
            ["Decisions", counts.decisions],
            ["Open blockers", counts.blockers],
          ] as const
        ).map(([l, n]) => (
          <div key={l} className="flex flex-col-reverse rounded-md border p-3 text-center">
            <dt className="text-xs text-muted-foreground">{l}</dt>
            <dd className="text-xl font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <SectionCard title="Recent work" icon={ActivityIcon} description={feed.hasMore ? "The 30 most recent items. See all in Activity." : undefined}>
          {items.length ? <Timeline groups={groupByDay(items, (i) => formatDate(i.iso, dates.format, tz))} slug={slug} dates={dates} /> : <p className="text-sm text-muted-foreground">Nothing logged on this project yet.</p>}
        </SectionCard>
        {project.canEdit ? (
          <SectionCard title="Project settings" icon={SettingsIcon}>
            <EditProjectForm slug={slug} project={project} />
          </SectionCard>
        ) : null}
      </div>
    </>
  );
}

export default function ProjectPage(props: PageProps<"/w/[workspace]/projects/[project]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Project params={props.params} />
    </Suspense>
  );
}
