import { Discussion } from "@/components/collaboration/discussion";
import { ArrowRightIcon, BrainIcon, GitBranchIcon, LinkIcon, PencilIcon, Repeat2Icon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddEvidence, MemoryOp } from "@/components/memory/memory-forms";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { TEMPLATES, TYPE_LABELS } from "@/server/memory/rules";
import { evidenceOptions, getMemory } from "@/server/memory/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Memory" };

async function Memory({ params }: { params: PageProps<"/w/[workspace]/memory/[id]">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const data = await getMemory(actor, id).catch(() => null);
  if (!data) notFound();
  const { m } = data;
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone);
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, workspace.dateFormat, "UTC");
  const options = data.canManage ? await evidenceOptions(actor) : null;
  const have = new Set(data.evidence.map((e) => `${e.type}:${e.refId}`));
  const idx = data.chain.findIndex((c) => c.id === m.id);
  const newer = idx >= 0 ? data.chain[idx + 1] : undefined;
  const older = idx > 0 ? data.chain[idx - 1] : undefined;

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/w/${slug}/memory`}>Memory</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{m.title}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{TYPE_LABELS[m.type]}</Badge>
          {m.status !== "active" ? <Badge variant={m.status === "superseded" ? "attention" : "muted"}>{m.status === "superseded" ? "Replaced" : "Archived"}</Badge> : null}
          <Badge variant="muted">{m.visibility === "private" ? "Only you" : m.visibility === "team" ? (data.teamName ?? "Team") : "Workspace"}</Badge>
          {m.topics.map((t) => (
            <Link key={t} href={`/w/${slug}/memory?topic=${encodeURIComponent(t)}`} className="rounded bg-muted px-1.5 py-0.5 text-xs hover:underline">
              #{t}
            </Link>
          ))}
        </div>
        <h1 className="font-serif text-h1 leading-tight text-balance">{m.title}</h1>
        <p className="text-sm text-muted-foreground">
          {[`Owner: ${data.ownerName}`, m.decidedOn ? `decided ${day(m.decidedOn)}` : `recorded ${fmt(m.createdAt)}`, m.reviewOn ? `review ${day(m.reviewOn)}` : null].filter(Boolean).join(" · ")}
          {data.project ? (
            <>
              {" · "}
              <Link href={`/w/${slug}/projects/${data.project.slug}`} className="underline-offset-4 hover:underline">
                {data.project.name}
              </Link>
            </>
          ) : null}
        </p>
        {newer ? (
          <Alert>
            <Repeat2Icon />
            <AlertTitle>Replaced by a newer record</AlertTitle>
            <AlertDescription>
              <Link href={`/w/${slug}/memory/${newer.id}`} className="underline underline-offset-4">
                {newer.title}
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}
        {data.canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/w/${slug}/memory/${m.id}/edit`}>
                <PencilIcon data-icon="inline-start" />
                Edit
              </Link>
            </Button>
            {m.status === "active" ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/w/${slug}/memory/new?supersedes=${m.id}`}>
                  <Repeat2Icon data-icon="inline-start" />
                  Replace with a new version
                </Link>
              </Button>
            ) : null}
            {m.status !== "superseded" ? (
              <MemoryOp slug={slug} memoryId={m.id} op={m.status === "archived" ? "restore" : "archive"} variant="ghost">
                {m.status === "archived" ? "Restore" : "Archive"}
              </MemoryOp>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <SectionCard title={TEMPLATES[m.type].label} icon={BrainIcon}>
          <dl className="flex flex-col gap-4">
            {TEMPLATES[m.type].fields
              .filter((f) => m.fields[f.key])
              .map((f) => (
                <div key={f.key} className="flex flex-col gap-1">
                  <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{f.label}</dt>
                  <dd className="text-sm leading-relaxed whitespace-pre-line">{m.fields[f.key]}</dd>
                </div>
              ))}
          </dl>
        </SectionCard>
        <aside className="flex flex-col gap-6" aria-label="Evidence and relationships">
          <SectionCard title="Evidence" icon={LinkIcon} description="Only records you can see are listed.">
            <div className="flex flex-col gap-3">
              {data.evidence.length ? (
                <ul className="flex flex-col gap-2">
                  {data.evidence.map((e) => (
                    <li key={e.id} className="flex items-start gap-2 text-sm">
                      <span className="flex-1">
                        <Link href={e.href} className="underline-offset-4 hover:underline">
                          {e.title}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {e.type === "activity" ? "Work" : e.type === "goal" ? "Goal" : "Library"}
                          {e.detail ? ` · ${e.detail}` : ""}
                        </span>
                      </span>
                      {data.canManage ? (
                        <MemoryOp slug={slug} memoryId={m.id} op="evidence.remove" target={e.id} variant="ghost">
                          Remove<span className="sr-only"> {e.title}</span>
                        </MemoryOp>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No evidence you can see.</p>
              )}
              {data.hiddenEvidence ? <p className="text-xs text-muted-foreground">{data.hiddenEvidence} more {data.hiddenEvidence === 1 ? "record isn't" : "records aren't"} visible to you.</p> : null}
              {options ? (
                <AddEvidence
                  slug={slug}
                  memoryId={m.id}
                  options={{ activity: options.activity.filter((o) => !have.has(`activity:${o.id}`)), goal: options.goal.filter((o) => !have.has(`goal:${o.id}`)), learning: options.learning.filter((o) => !have.has(`learning:${o.id}`)) }}
                />
              ) : null}
            </div>
          </SectionCard>
          <SectionCard title="Relationships" icon={GitBranchIcon}>
            <div className="flex flex-col gap-4 text-sm">
              {data.chain.length > 1 ? (
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-medium text-muted-foreground">History, oldest first</p>
                  <ol className="flex flex-col gap-1">
                    {data.chain.map((c) => (
                      <li key={c.id} className="flex items-center gap-1.5">
                        <ArrowRightIcon className="size-3 text-muted-foreground" aria-hidden />
                        {c.id === m.id ? (
                          <span className="font-medium">{c.title} (this)</span>
                        ) : (
                          <Link href={`/w/${slug}/memory/${c.id}`} className="underline-offset-4 hover:underline">
                            {c.title}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {older ? (
                <p>
                  Replaces{" "}
                  <Link href={`/w/${slug}/memory/${older.id}`} className="underline underline-offset-4">
                    {older.title}
                  </Link>
                </p>
              ) : null}
              {data.related.length ? (
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-medium text-muted-foreground">Shares evidence with</p>
                  <ul className="flex flex-col gap-1">
                    {data.related.map((r) => (
                      <li key={r.id}>
                        <Link href={`/w/${slug}/memory/${r.id}`} className="underline-offset-4 hover:underline">
                          {r.title}
                        </Link>{" "}
                        <span className="text-xs text-muted-foreground">{TYPE_LABELS[r.type]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {data.chain.length <= 1 && !data.related.length ? <p className="text-muted-foreground">No related records yet.</p> : null}
            </div>
          </SectionCard>
        </aside>
      </div>
      <Discussion actor={actor} slug={slug} type="memory" id={m.id} dateFormat={workspace.dateFormat} timezone={workspace.timezone} />
    </>
  );
}

export default function MemoryPage(props: PageProps<"/w/[workspace]/memory/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Memory params={props.params} />
    </Suspense>
  );
}
