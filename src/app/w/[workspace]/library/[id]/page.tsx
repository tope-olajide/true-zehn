import { Discussion } from "@/components/collaboration/discussion";
import { BookOpenIcon, ExternalLinkIcon, FileTextIcon, HighlighterIcon, LightbulbIcon, NotebookPenIcon, SettingsIcon, TargetIcon, Trash2Icon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GoalProgress } from "@/components/goals/goal-bits";
import { GoalLinkForm, ItemEditForm, LibOp, ReflectionForm, Reader, SummarizeButton, SummaryEditor } from "@/components/library/library-forms";
import { AiLabel } from "@/components/shared/ai-label";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { listProjects, myTeams } from "@/server/activity/service";
import { linkableGoals } from "@/server/goals/service";
import { readingMinutes, STATUS_LABELS, TYPE_LABELS } from "@/server/library/rules";
import { getItem } from "@/server/library/service";
import { RememberedIn } from "@/components/memory/remembered-in";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Library item" };

async function Item({ params, searchParams }: { params: PageProps<"/w/[workspace]/library/[id]">["params"]; searchParams: PageProps<"/w/[workspace]/library/[id]">["searchParams"] }) {
  const [{ workspace: slug, id }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const data = await getItem(actor, id).catch(() => null);
  if (!data) notFound();
  const { item, mine } = data;
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true });
  const [teams, projects, goals] = mine ? await Promise.all([myTeams(actor), listProjects(actor), linkableGoals(actor)]) : [[], [], data.canWrite ? await linkableGoals(actor) : []];
  const linkGoals = goals.filter((g) => !data.goals.some((x) => x.id === g.id));
  const text = item.content ?? item.notes;
  const paragraphs = text ? text.split(/\n{2,}|\n(?=\S)/).map((p) => p.trim()).filter(Boolean).slice(0, 600) : [];
  const warning = typeof sp.warning === "string" ? sp.warning.slice(0, 300) : item.fetchError;
  const myReflections = data.reflections.filter((r) => r.memberId === actor.memberId);
  const others = data.reflections.filter((r) => r.memberId !== actor.memberId);
  const minutes = readingMinutes(item.wordCount);

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/w/${slug}/library`}>Library</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{item.title}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{TYPE_LABELS[item.type]}</Badge>
          <Badge variant={item.status === "completed" ? "success" : item.status === "reading" ? "info" : "muted"}>{STATUS_LABELS[item.status]}</Badge>
          <Badge variant="muted">{item.visibility === "private" ? "Only you" : item.visibility === "team" ? (data.teamName ?? "Team") : "Workspace"}</Badge>
          {item.topics.map((t) => (
            <Link key={t} href={`/w/${slug}/library?topic=${encodeURIComponent(t)}`} className="rounded bg-muted px-1.5 py-0.5 text-xs hover:underline">
              #{t}
            </Link>
          ))}
        </div>
        <h1 className="font-serif text-h1 leading-tight text-balance">{item.title}</h1>
        <p className="text-sm text-muted-foreground">
          {[mine ? null : `Saved by ${data.ownerName}`, item.author, item.siteName, minutes ? `${minutes} min read` : null, `saved ${fmt(item.savedAt)}`].filter(Boolean).join(" · ")}
          {data.project ? (
            <>
              {" · "}
              <Link href={`/w/${slug}/projects/${data.project.slug}`} className="underline-offset-4 hover:underline">
                {data.project.name}
              </Link>
            </>
          ) : null}
        </p>
        <div className="flex flex-wrap gap-2">
          {item.url ? (
            <Button asChild size="sm" variant="outline">
              <a href={item.url} target="_blank" rel="noreferrer noopener nofollow">
                Open original <ExternalLinkIcon data-icon="inline-end" />
              </a>
            </Button>
          ) : null}
          {item.pdfKey ? (
            <Button asChild size="sm" variant="outline">
              <a href={`/api/library-files/${item.id}`} target="_blank" rel="noreferrer">
                <FileTextIcon data-icon="inline-start" />
                Open PDF
              </a>
            </Button>
          ) : null}
          {mine && item.status !== "reading" && item.status !== "completed" ? (
            <LibOp slug={slug} itemId={item.id} op="status" fields={{ status: "reading" }}>
              <BookOpenIcon data-icon="inline-start" />
              Start reading
            </LibOp>
          ) : null}
          {mine && item.status !== "completed" ? (
            <LibOp slug={slug} itemId={item.id} op="status" fields={{ status: "completed" }} variant="default">
              Mark completed
            </LibOp>
          ) : null}
          {mine && item.status !== "inbox" ? (
            <LibOp slug={slug} itemId={item.id} op="status" fields={{ status: "inbox" }} variant="ghost">
              Back to Inbox
            </LibOp>
          ) : null}
        </div>
        {warning ? (
          <Alert>
            <AlertDescription>{warning}</AlertDescription>
          </Alert>
        ) : null}
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Summary and key ideas" icon={LightbulbIcon}>
            {item.summary ? (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {item.summarySource === "ai" && item.summaryModel && item.summaryAt ? <AiLabel model={item.summaryModel} generatedAt={item.summaryAt} when={fmt(item.summaryAt)} /> : item.summarySource === "edited" ? <Badge variant="outline">Edited by {mine ? "you" : data.ownerName}</Badge> : <Badge variant="outline">Opening sentences</Badge>}
                </div>
                <p className="text-sm leading-relaxed">{item.summary}</p>
                {item.keyIdeas?.length ? (
                  <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
                    {item.keyIdeas.map((k, i) => (
                      <li key={i}>
                        {k.idea}
                        {k.quote ? <span className="block text-xs text-muted-foreground">“{k.quote}”</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{mine ? "No summary yet." : "The owner hasn't added a summary."}</p>
            )}
            {mine ? (
              <div className="mt-4 flex flex-wrap items-start gap-2">
                <SummarizeButton
                  slug={slug}
                  itemId={item.id}
                  label={item.summarySource === "ai" ? "Summarise again with AI" : "Summarise with AI"}
                  note={item.visibility === "private" ? "Sends this item's text to Netlify AI Gateway only when you click. The summary stays as private as the item." : undefined}
                />
                <SummaryEditor slug={slug} itemId={item.id} summary={item.summary ?? ""} keyIdeas={(item.keyIdeas ?? []).map((k) => k.idea)} />
              </div>
            ) : null}
          </SectionCard>

          {paragraphs.length ? (
            <SectionCard title="Read" icon={BookOpenIcon} description={data.canWrite ? "Select a passage to highlight it." : undefined}>
              <Reader slug={slug} itemId={item.id} paragraphs={paragraphs} canHighlight={data.canWrite} />
            </SectionCard>
          ) : item.type !== "note" ? (
            <SectionCard title="Read" icon={BookOpenIcon}>
              <p className="text-sm text-muted-foreground">There&apos;s no readable text for this item{item.url ? "; open the original" : ""}. You can still add notes, highlights you paste, and reflections.</p>
              {data.canWrite ? (
                <div className="mt-3">
                  <Reader slug={slug} itemId={item.id} paragraphs={[]} canHighlight />
                </div>
              ) : null}
            </SectionCard>
          ) : null}
        </div>

        <aside className="flex flex-col gap-6" aria-label="Highlights, reflections and links">
          <SectionCard title="Highlights" icon={HighlighterIcon} description={item.visibility === "private" ? "Only you see these." : "Everyone who can see this item sees these."}>
            {data.highlights.length ? (
              <ul className="flex flex-col gap-3">
                {data.highlights.map((h) => (
                  <li key={h.id} className="flex flex-col gap-1">
                    <blockquote className="border-l-2 border-attention pl-3 text-sm">{h.quote}</blockquote>
                    {h.note ? <p className="text-xs text-muted-foreground">{h.note}</p> : null}
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      {h.memberId === actor.memberId ? "You" : h.name}
                      {h.memberId === actor.memberId ? (
                        <LibOp slug={slug} itemId={item.id} op="highlight.delete" fields={{ target: h.id }} variant="ghost">
                          Remove<span className="sr-only"> highlight</span>
                        </LibOp>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No highlights yet.</p>
            )}
          </SectionCard>
          <SectionCard title="Reflections" icon={NotebookPenIcon} description="Private by default.">
            <div className="flex flex-col gap-4">
              {others.map((r) => (
                <div key={r.id} className="flex flex-col gap-1 text-sm">
                  <p className="whitespace-pre-line">{r.body}</p>
                  <span className="text-xs text-muted-foreground">{r.name}</span>
                </div>
              ))}
              {myReflections.map((r) => (
                <div key={r.id} className="flex flex-col gap-2 rounded-md border p-2">
                  <ReflectionForm slug={slug} itemId={item.id} existing={r} canShare={item.visibility !== "private"} />
                  <LibOp slug={slug} itemId={item.id} op="reflection.delete" fields={{ target: r.id }} variant="ghost" confirmText="Delete this reflection?">
                    <Trash2Icon data-icon="inline-start" />
                    Delete
                  </LibOp>
                </div>
              ))}
              {data.canWrite ? <ReflectionForm slug={slug} itemId={item.id} canShare={item.visibility !== "private"} /> : null}
            </div>
          </SectionCard>
          <RememberedIn actor={actor} slug={slug} type="learning" id={item.id} canWrite={data.canWrite} />
          <SectionCard title="Goals" icon={TargetIcon}>
            <div className="flex flex-col gap-3">
              {data.goals.length ? (
                <ul className="flex flex-col gap-2">
                  {data.goals.map((g) => (
                    <li key={g.id} className="flex flex-col gap-1">
                      <Link href={`/w/${slug}/goals/${g.id}`} className="text-sm font-medium underline-offset-4 hover:underline">
                        {g.title}
                      </Link>
                      <GoalProgress value={g.progress} label={g.title} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Not linked to a goal.</p>
              )}
              {data.canWrite ? <GoalLinkForm slug={slug} itemId={item.id} goals={linkGoals} /> : null}
            </div>
          </SectionCard>
          {mine ? (
            <SectionCard title="Details" icon={SettingsIcon}>
              <div className="flex flex-col gap-4">
                <ItemEditForm slug={slug} item={item} teams={teams} projects={projects} />
                <LibOp slug={slug} itemId={item.id} op="delete" variant="ghost" confirmText="Delete this item, its highlights and reflections?">
                  <Trash2Icon data-icon="inline-start" />
                  Delete item
                </LibOp>
              </div>
            </SectionCard>
          ) : null}
        </aside>
      </div>
      <Discussion actor={actor} slug={slug} type="learning" id={item.id} dateFormat={workspace.dateFormat} timezone={workspace.timezone} />
    </>
  );
}

export default function LibraryItemPage(props: PageProps<"/w/[workspace]/library/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Item params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
