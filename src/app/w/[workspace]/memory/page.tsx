import { BrainIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatDate } from "@/lib/time";
import { listProjects } from "@/server/activity/service";
import { can } from "@/server/authz/policy";
import { memoryTypes, type MemoryType } from "@/server/db/schema/memory";
import { groupRecords, TYPE_LABELS, type GroupBy } from "@/server/memory/rules";
import { memoryTopics, searchMemory, type MemoryFilters } from "@/server/memory/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Memory" };

/** Renders ts_headline output; « » mark the matches (no HTML from the database). */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/«|»/);
  return (
    <p className="line-clamp-2 text-sm text-muted-foreground">
      {parts.map((p, i) => (i % 2 ? <mark key={i} className="rounded-sm bg-attention/25 px-0.5 text-foreground">{p}</mark> : <span key={i}>{p}</span>))}
    </p>
  );
}

async function MemoryList({ params, searchParams }: { params: PageProps<"/w/[workspace]/memory">["params"]; searchParams: PageProps<"/w/[workspace]/memory">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const f: MemoryFilters = {
    q: s("q").slice(0, 120),
    type: (memoryTypes as readonly string[]).includes(s("type")) ? (s("type") as MemoryType) : null,
    projectId: /^[0-9a-f-]{36}$/.test(s("project")) ? s("project") : null,
    topic: s("topic").slice(0, 32) || null,
    status: s("status") === "all" || s("status") === "superseded" || s("status") === "archived" ? (s("status") as MemoryFilters["status"]) : "active",
  };
  const group: GroupBy = s("group") === "project" || s("group") === "topic" || s("group") === "month" ? (s("group") as GroupBy) : "none";
  const [rows, projects, topics] = await Promise.all([searchMemory(actor, f), listProjects(actor), memoryTopics(actor)]);
  const canWrite = can(actor.role, "content.write");
  const groups = groupRecords(rows, group);
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, workspace.dateFormat, "UTC");
  const filtered = f.q || f.type || f.projectId || f.topic || f.status !== "active";
  return (
    <>
      <PageHeader
        title="Memory"
        description="Decisions, lessons, processes and context the team chose to keep, each with its evidence. Nothing is added automatically."
        actions={
          canWrite ? (
            <Button asChild size="sm">
              <Link href={`/w/${slug}/memory/new`}>
                <PlusIcon data-icon="inline-start" />
                New memory
              </Link>
            </Button>
          ) : null
        }
      />
      <form role="search" action={`/w/${slug}/memory`} className="flex flex-wrap items-end gap-2">
        <Input name="q" defaultValue={f.q} placeholder="Search decisions, lessons, rationale…" aria-label="Search memory" className="max-w-72" />
        <NativeSelect name="type" defaultValue={f.type ?? ""} aria-label="Kind" size="sm">
          <NativeSelectOption value="">All kinds</NativeSelectOption>
          {memoryTypes.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {TYPE_LABELS[t]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {projects.length ? (
          <NativeSelect name="project" defaultValue={f.projectId ?? ""} aria-label="Project" size="sm">
            <NativeSelectOption value="">All projects</NativeSelectOption>
            {projects.map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : null}
        {topics.length ? (
          <NativeSelect name="topic" defaultValue={f.topic ?? ""} aria-label="Topic" size="sm">
            <NativeSelectOption value="">All topics</NativeSelectOption>
            {topics.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {t}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : null}
        <NativeSelect name="status" defaultValue={f.status} aria-label="Status" size="sm">
          <NativeSelectOption value="active">Current</NativeSelectOption>
          <NativeSelectOption value="superseded">Replaced</NativeSelectOption>
          <NativeSelectOption value="archived">Archived</NativeSelectOption>
          <NativeSelectOption value="all">All</NativeSelectOption>
        </NativeSelect>
        <NativeSelect name="group" defaultValue={group} aria-label="Group by" size="sm">
          <NativeSelectOption value="none">Newest first</NativeSelectOption>
          <NativeSelectOption value="project">By project</NativeSelectOption>
          <NativeSelectOption value="topic">By topic</NativeSelectOption>
          <NativeSelectOption value="month">By month</NativeSelectOption>
        </NativeSelect>
        <Button type="submit" size="sm" variant="outline">
          Search
        </Button>
        {filtered || group !== "none" ? (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/w/${slug}/memory`}>Clear</Link>
          </Button>
        ) : null}
      </form>
      {rows.length ? (
        groups.map((g) => (
          <section key={g.key || "all"} className="flex flex-col gap-2" aria-label={g.key || "Records"}>
            {g.key ? <h2 className="text-sm font-semibold">{group === "topic" && !g.key.startsWith("No ") ? `#${g.key}` : g.key}</h2> : null}
            <ul className="flex flex-col divide-y rounded-lg border">
              {g.rows.map((r) => (
                <li key={r.id} className="flex flex-col gap-1 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/w/${slug}/memory/${r.id}`} className="font-medium underline-offset-4 hover:underline">
                      {r.title}
                    </Link>
                    <Badge variant="outline">{TYPE_LABELS[r.type]}</Badge>
                    {r.status !== "active" ? <Badge variant={r.status === "superseded" ? "attention" : "muted"}>{r.status === "superseded" ? "Replaced" : "Archived"}</Badge> : null}
                  </div>
                  {r.snippet ? <Snippet text={r.snippet} /> : r.headline ? <p className="line-clamp-2 text-sm text-muted-foreground">{r.headline}</p> : null}
                  <p className="text-xs text-muted-foreground">{[r.ownerName, r.teamName, r.projectName, r.decidedOn ? day(r.decidedOn) : formatDate(r.createdAt, workspace.dateFormat, workspace.timezone)].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BrainIcon />
            </EmptyMedia>
            <EmptyTitle>{filtered ? "Nothing matches" : "No memories yet"}</EmptyTitle>
            <EmptyDescription>Record a decision or a lesson here, or use Save as memory on a piece of work, a goal or a Library item.</EmptyDescription>
          </EmptyHeader>
          {canWrite && !filtered ? (
            <EmptyContent>
              <Button asChild size="sm">
                <Link href={`/w/${slug}/memory/new`}>New memory</Link>
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      )}
    </>
  );
}

export default function MemoryListPage(props: PageProps<"/w/[workspace]/memory">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MemoryList params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
