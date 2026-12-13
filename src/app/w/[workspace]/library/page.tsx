import { BookMarkedIcon, FlameIcon, HighlighterIcon, TargetIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CaptureDialog, ReadingGoalForm } from "@/components/library/library-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { formatDate } from "@/lib/time";
import { listProjects } from "@/server/activity/service";
import { can } from "@/server/authz/policy";
import { learningTypes, type LearningType } from "@/server/db/schema/library";
import { readingMinutes, TYPE_LABELS } from "@/server/library/rules";
import { libraryCounts, listLibrary, myHighlights, myTopics, readingGoal, type LibraryView } from "@/server/library/service";
import { myTeams } from "@/server/activity/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Library" };

const VIEWS: [LibraryView | "highlights", string][] = [
  ["inbox", "Inbox"],
  ["reading", "Reading"],
  ["completed", "Completed"],
  ["highlights", "Highlights"],
  ["notes", "Notes"],
  ["team", "Team Library"],
];

async function Library({ params, searchParams }: { params: PageProps<"/w/[workspace]/library">["params"]; searchParams: PageProps<"/w/[workspace]/library">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const view = (VIEWS.find(([v]) => v === sp.view)?.[0] ?? "inbox") as LibraryView | "highlights";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const type = typeof sp.type === "string" && (learningTypes as readonly string[]).includes(sp.type) ? (sp.type as LearningType) : null;
  const topic = typeof sp.topic === "string" ? sp.topic.slice(0, 32) : null;
  const canWrite = can(actor.role, "content.write");
  const [items, highlights, counts, topics, goal, teams, projects] = await Promise.all([
    view === "highlights" ? Promise.resolve([]) : listLibrary(actor, view, { q, type, topic }),
    view === "highlights" ? myHighlights(actor) : Promise.resolve([]),
    libraryCounts(actor),
    myTopics(actor),
    readingGoal(actor),
    myTeams(actor),
    listProjects(actor),
  ]);
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone);
  const href = (p: Record<string, string | null>) => {
    const qs = new URLSearchParams(Object.entries({ view, q: q || null, type, topic, ...p }).filter(([, v]) => v && v !== "inbox") as [string, string][]);
    return `/w/${slug}/library${qs.size ? `?${qs}` : ""}`;
  };
  const countFor: Record<string, number | undefined> = { inbox: counts.inbox, reading: counts.reading, completed: counts.completed, notes: counts.notes };

  return (
    <>
      <PageHeader title="Library" description="What you read, watch and learn, with highlights, reflections and summaries. Private unless you share it." actions={canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/w/${slug}/library/capture`}>Capture and import</Link>
            </Button>
            <CaptureDialog slug={slug} teams={teams} projects={projects} />
          </div>
        ) : null} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <nav aria-label="Library views" className="flex flex-wrap gap-1">
            {VIEWS.map(([v, label]) => (
              <Button key={v} asChild size="sm" variant={view === v ? "secondary" : "ghost"}>
                <Link href={href({ view: v, type: null, topic: null })} aria-current={view === v ? "page" : undefined}>
                  {label}
                  {countFor[v] ? <span className="text-xs text-muted-foreground tabular-nums">{countFor[v]}</span> : null}
                </Link>
              </Button>
            ))}
          </nav>
          {view !== "highlights" ? (
            <form className="flex flex-wrap items-end gap-2" role="search" action={`/w/${slug}/library`}>
              {view !== "inbox" ? <input type="hidden" name="view" value={view} /> : null}
              <Input name="q" defaultValue={q} placeholder="Search titles, notes and summaries" aria-label="Search the library" className="max-w-64" />
              <NativeSelect name="type" defaultValue={type ?? ""} aria-label="Type" size="sm">
                <NativeSelectOption value="">All types</NativeSelectOption>
                {learningTypes.map((t) => (
                  <NativeSelectOption key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {topics.length ? (
                <NativeSelect name="topic" defaultValue={topic ?? ""} aria-label="Topic" size="sm">
                  <NativeSelectOption value="">All topics</NativeSelectOption>
                  {topics.map((t) => (
                    <NativeSelectOption key={t} value={t}>
                      {t}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              ) : null}
              <Button type="submit" size="sm" variant="outline">
                Search
              </Button>
              {q || type || topic ? (
                <Button asChild size="sm" variant="ghost">
                  <Link href={href({ q: null, type: null, topic: null })}>Clear</Link>
                </Button>
              ) : null}
            </form>
          ) : null}

          {view === "highlights" ? (
            highlights.length ? (
              <ul className="flex flex-col gap-3">
                {highlights.map((h) => (
                  <li key={h.id} className="flex flex-col gap-1 rounded-lg border p-3">
                    <blockquote className="border-l-2 border-attention pl-3 text-sm">{h.quote}</blockquote>
                    {h.note ? <p className="text-sm text-muted-foreground">{h.note}</p> : null}
                    <Link href={`/w/${slug}/library/${h.itemId}`} className="text-xs underline-offset-4 hover:underline">
                      {h.itemTitle} · {fmt(h.createdAt)}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <HighlighterIcon />
                  </EmptyMedia>
                  <EmptyTitle>No highlights yet</EmptyTitle>
                  <EmptyDescription>Open an item, select a passage, and click Save highlight.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )
          ) : items.length ? (
            <ul className="flex flex-col divide-y rounded-lg border">
              {items.map((i) => (
                <li key={i.id} className="flex flex-col gap-1 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/w/${slug}/library/${i.id}`} className="font-medium underline-offset-4 hover:underline">
                      {i.title}
                    </Link>
                    <Badge variant="outline">{TYPE_LABELS[i.type]}</Badge>
                    {i.visibility !== "private" ? <Badge variant="muted">{i.visibility === "team" ? (i.teamName ?? "Team") : "Workspace"}</Badge> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[view === "team" ? i.ownerName : null, i.author ?? i.siteName, readingMinutes(i.wordCount) ? `${readingMinutes(i.wordCount)} min` : null, `saved ${fmt(i.savedAt)}`].filter(Boolean).join(" · ")}
                  </p>
                  {i.summary || i.excerpt ? <p className="line-clamp-2 text-sm text-muted-foreground">{i.summary ?? i.excerpt}</p> : null}
                  {i.topics.length ? (
                    <p className="flex flex-wrap gap-1">
                      {i.topics.map((t) => (
                        <Link key={t} href={href({ topic: t })} className="rounded bg-muted px-1.5 py-0.5 text-xs hover:underline">
                          #{t}
                        </Link>
                      ))}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BookMarkedIcon />
                </EmptyMedia>
                <EmptyTitle>{q || type || topic ? "Nothing matches" : view === "team" ? "Nothing shared yet" : "Nothing here yet"}</EmptyTitle>
                <EmptyDescription>
                  {view === "team" ? "Items teammates share with your team or the workspace appear here. Private items never do." : "Use Save to library for a link, a note, a book or course, or a PDF."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
        <aside className="flex flex-col gap-6" aria-label="Reading goal">
          <SectionCard title="Reading goal" icon={TargetIcon} description="Optional. Only you see it.">
            {goal ? (
              <div className="mb-4 flex flex-col gap-2">
                <p className="text-sm">
                  {goal.progress.done} of {goal.progress.target} this {goal.goal.period}
                  {goal.progress.metThisPeriod ? " · done, nice" : ""}
                </p>
                <Progress value={Math.min(100, (goal.progress.done / goal.progress.target) * 100)} aria-label={`Reading goal: ${goal.progress.done} of ${goal.progress.target} this ${goal.goal.period}`} />
                {goal.goal.streaks ? (
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <FlameIcon className="size-4 text-attention" aria-hidden />
                    {goal.progress.current ? `${goal.progress.current} ${goal.goal.period}${goal.progress.current === 1 ? "" : "s"} in a row` : "Pick up any time"} · best {goal.progress.best}
                  </p>
                ) : null}
              </div>
            ) : null}
            <ReadingGoalForm slug={slug} goal={goal ? { period: goal.goal.period, target: goal.goal.target, streaks: goal.goal.streaks } : null} />
          </SectionCard>
        </aside>
      </div>
    </>
  );
}

export default function LibraryPage(props: PageProps<"/w/[workspace]/library">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Library params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
