import { Discussion } from "@/components/collaboration/discussion";
import { BrainIcon, ActivityIcon, BellIcon, BellOffIcon, CalendarClockIcon, CheckIcon, FlagIcon, GavelIcon, InfoIcon, LineChartIcon, PencilIcon, PlusIcon, ScrollTextIcon, Trash2Icon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfidenceTrail, GoalProgress, GoalStatusBadge, ProgressHistoryChart, RiskFlag } from "@/components/goals/goal-bits";
import { GoalOp, GoalPick, MilestoneForm, StakeholderForm, UpdateEditor } from "@/components/goals/goal-forms";
import { Markdown } from "@/components/shared/markdown";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/time";
import { recentForLinking } from "@/server/activity/service";
import { CADENCE_LABELS, explainProgress } from "@/server/goals/rules";
import { getGoal } from "@/server/goals/service";
import { goalStory, pendingSuggestions } from "@/server/goals/ai-service";
import { learningForGoal, linkableLearning } from "@/server/library/service";
import { decisionsForGoal } from "@/server/memory/service";
import { LearningPick } from "@/components/library/learning-pick";
import { StoryButton, SuggestionButtons, SuggestLinksButton } from "@/components/goals/goal-ai";
import { AiLabel } from "@/components/shared/ai-label";
import { goalFormOptions } from "@/server/goals/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Goal" };

const KIND_LABEL: Record<string, string> = { shipped: "Shipped", progress: "Progress", decision: "Decision", blocker: "Blocker", plan: "Plan", action: "Action" };
const VIS_LABEL = { private: "Only the owner", team: "Team and stakeholders", workspace: "Everyone in the workspace" } as const;

async function Goal({ params }: { params: PageProps<"/w/[workspace]/goals/[id]">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const data = await getGoal(actor, id).catch(() => null);
  if (!data) notFound();
  const { goal: g, ancestors, children, updates, milestones, people, stakeholders, links } = data;
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true });
  const [opts, recent] = data.canManage || data.canUpdate ? await Promise.all([goalFormOptions(actor), recentForLinking(actor)]) : [null, []];
  const [story, suggestions, learned, linkableItems, memoryDecisions] = await Promise.all([
    goalStory(actor, g.id),
    data.canUpdate ? pendingSuggestions(actor, g.id) : Promise.resolve([]),
    learningForGoal(actor, g.id),
    data.canUpdate ? linkableLearning(actor, g.visibility) : Promise.resolve([]),
    decisionsForGoal(actor, g.id),
  ]);
  const linkedIds = new Set(links.map((l) => l.id));
  const chrono = [...updates].reverse();
  const contributors = people.filter((p) => p.role === "contributor");
  const followers = people.filter((p) => p.role === "follower");
  const decisions = links.filter((l) => l.kind === "decision");
  const archived = Boolean(g.archivedAt);

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/w/${slug}/goals`}>Goal Journals</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          {ancestors.map((a) => (
            <span key={a.id} className="contents">
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href={`/w/${slug}/goals/${a.id}`}>{a.title}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
            </span>
          ))}
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{g.title}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{g.type === "key_result" ? "Key result" : g.type === "objective" ? "Objective" : "Goal"}</Badge>
          <GoalStatusBadge status={g.status} />
          {archived ? <Badge variant="muted">Archived</Badge> : null}
          <span className="text-xs text-muted-foreground">{VIS_LABEL[g.visibility]}</span>
        </div>
        <h1 className="text-h1 font-semibold text-balance">{g.title}</h1>
        <p className="text-sm text-muted-foreground">
          Owner: {g.ownerName}
          {g.teamName ? ` · ${g.teamName}` : ""}
          {g.startDate ? ` · ${g.startDate}` : ""}
          {g.dueDate ? ` to ${g.dueDate}` : ""}
          {g.confidence ? ` · confidence ${g.confidence}/10` : ""}
        </p>
        <div className="max-w-xl">
          <GoalProgress value={g.progress} label={g.title} />
          <p className="mt-1 text-xs text-muted-foreground">How this is counted: {explainProgress(g.progressMode, g, children.filter((c) => !c.archivedAt).length)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.following ? (
            <GoalOp slug={slug} goalId={g.id} op="unfollow" variant="ghost">
              <BellOffIcon data-icon="inline-start" />
              Unfollow
            </GoalOp>
          ) : g.ownerMemberId !== actor.memberId ? (
            <GoalOp slug={slug} goalId={g.id} op="follow">
              <BellIcon data-icon="inline-start" />
              Follow
            </GoalOp>
          ) : null}
          {data.canManage ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/w/${slug}/goals/${g.id}/edit`}>
                <PencilIcon data-icon="inline-start" />
                Edit
              </Link>
            </Button>
          ) : null}
          {data.canAddChild ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/w/${slug}/goals/new?parent=${g.id}`}>
                <PlusIcon data-icon="inline-start" />
                Add key result
              </Link>
            </Button>
          ) : null}
          {data.canManage ? (
            <GoalOp slug={slug} goalId={g.id} op={archived ? "restore" : "archive"} variant="ghost" confirmText={archived ? undefined : "Archive this goal? Its journal stays, and you can restore it."}>
              {archived ? "Restore" : "Archive"}
            </GoalOp>
          ) : null}
        </div>
        <RiskFlag risk={g.risk} />
        {data.gapNote ? (
          <Alert>
            <InfoIcon />
            <AlertTitle>Evidence gap (only you and goal managers see this)</AlertTitle>
            <AlertDescription>{data.gapNote}</AlertDescription>
          </Alert>
        ) : null}
        {g.description ? <Markdown text={g.description} /> : null}
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {data.canUpdate && !archived ? (
            <SectionCard title="Post an update" icon={ScrollTextIcon} description={`Followers${stakeholders.length ? " and stakeholder teams" : ""} get it in their notifications. ${g.nextUpdateDue ? `Next update due ${g.nextUpdateDue}.` : ""}`}>
              <UpdateEditor slug={slug} goalId={g.id} mode={g.progressMode} current={g.progressMode === "metric" ? (g.currentValue ?? g.startValue ?? 0) : g.progress} unit={g.unit} status={g.status} confidence={g.confidence} />
            </SectionCard>
          ) : null}

          <Tabs defaultValue="updates">
            <TabsList>
              <TabsTrigger value="updates">Updates ({updates.length})</TabsTrigger>
              <TabsTrigger value="work">Linked work ({links.length})</TabsTrigger>
              <TabsTrigger value="decisions">Decision log ({decisions.length + memoryDecisions.length})</TabsTrigger>
              <TabsTrigger value="learned">What we learned ({learned.length})</TabsTrigger>
              <TabsTrigger value="story">Story</TabsTrigger>
            </TabsList>
            <TabsContent value="updates" className="flex flex-col gap-4 pt-2">
              {updates.length ? (
                <ol className="flex flex-col gap-4" aria-label="Updates, newest first">
                  {updates.map((u) => (
                    <li key={u.id} className="flex flex-col gap-2 rounded-lg border p-4">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{u.authorName}</span>
                        <GoalStatusBadge status={u.status} />
                        <span className="text-xs text-muted-foreground">
                          {Math.round(u.progress)}%{u.confidence ? ` · confidence ${u.confidence}/10` : ""} · <time dateTime={u.publishedAt.toISOString()}>{fmt(u.publishedAt)}</time>
                        </span>
                        {u.aiDrafted ? <Badge variant="ai">Drafted with AI</Badge> : null}
                      </div>
                      <Markdown text={u.body} />
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">No updates yet. The first update starts the journal.</p>
              )}
            </TabsContent>
            <TabsContent value="work" className="flex flex-col gap-4 pt-2">
              {data.canUpdate && !archived ? (
                <div className="flex flex-col gap-3 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">Suggested links</p>
                    <SuggestLinksButton slug={slug} goalId={g.id} />
                  </div>
                  {suggestions.length ? (
                    <ul className="flex flex-col divide-y" aria-label="Suggested links waiting for you">
                      {suggestions.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                          <span className="flex min-w-48 flex-1 flex-col">
                            <Link href={`/w/${slug}/activity/${s.id}`} className="underline-offset-4 hover:underline">
                              {s.title}
                            </Link>
                            <span className="text-xs text-muted-foreground">
                              {s.source === "ai" ? "Suggested by AI" : "Suggested by keyword match"}
                              {s.reason ? `: ${s.reason}` : ""}
                            </span>
                          </span>
                          <SuggestionButtons slug={slug} goalId={g.id} activityId={s.id} title={s.title} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">Finds recent work that looks related. Nothing is linked until you confirm it.</p>
                  )}
                </div>
              ) : null}
              {data.canUpdate && !archived ? (
                <GoalPick
                  slug={slug}
                  goalId={g.id}
                  op="link"
                  label="Link recent work"
                  button="Link"
                  empty="Recent work you can see is already linked, or nothing was logged in the last 14 days. Link older items from their Activity page."
                  options={recent.filter((r) => !linkedIds.has(r.id)).map((r) => ({ id: r.id, label: r.title }))}
                />
              ) : null}
              {links.length ? (
                <ul className="flex flex-col divide-y">
                  {links.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                      <Badge variant="outline">{KIND_LABEL[l.kind] ?? l.kind}</Badge>
                      <Link href={`/w/${slug}/activity/${l.id}`} className="flex-1 underline-offset-4 hover:underline">
                        {l.title}
                      </Link>
                      <span className="text-xs text-muted-foreground">{fmt(l.occurredAt)}</span>
                      {data.canUpdate ? (
                        <GoalOp slug={slug} goalId={g.id} op="unlink" target={l.id} variant="ghost">
                          Unlink
                        </GoalOp>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No work linked yet. Linked pull requests, decisions and shipped work show what moved this goal.</p>
              )}
            </TabsContent>
            <TabsContent value="decisions" className="flex flex-col gap-4 pt-2">
              {memoryDecisions.length ? (
                <ol className="flex flex-col gap-2" aria-label="Recorded decisions">
                  {memoryDecisions.map((d) => (
                    <li key={d.id} className="flex items-start gap-2 text-sm">
                      <BrainIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="flex-1">
                        <Link href={`/w/${slug}/memory/${d.id}`} className="font-medium underline-offset-4 hover:underline">
                          {d.title}
                        </Link>
                        {d.status === "superseded" ? <span className="text-xs text-muted-foreground"> · replaced</span> : null}
                        <span className="block text-xs text-muted-foreground">{d.headline}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {data.canUpdate ? (
                <Button asChild size="sm" variant="outline" className="self-start">
                  <Link href={`/w/${slug}/memory/new?from=goal:${g.id}`}>Record a decision</Link>
                </Button>
              ) : null}
              {decisions.length ? (
                <ol className="flex flex-col gap-2">
                  {decisions.map((d) => (
                    <li key={d.id} className="flex items-start gap-2 text-sm">
                      <GavelIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="flex-1">
                        <Link href={`/w/${slug}/activity/${d.id}`} className="underline-offset-4 hover:underline">
                          {d.title}
                        </Link>
                        <span className="block text-xs text-muted-foreground">{fmt(d.occurredAt)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : memoryDecisions.length ? null : (
                <p className="text-sm text-muted-foreground">Decisions recorded for this goal, and Decision work linked to it, appear here in order.</p>
              )}
            </TabsContent>
            <TabsContent value="learned" className="flex flex-col gap-4 pt-2">
              {data.canUpdate && !archived ? (
                <LearningPick slug={slug} goalId={g.id} items={linkableItems.filter((i) => !learned.some((l) => l.id === i.id))} />
              ) : null}
              {learned.length ? (
                <ul className="flex flex-col divide-y">
                  {learned.map((l) => (
                    <li key={l.id} className="flex flex-col gap-1 py-2">
                      <Link href={`/w/${slug}/library/${l.id}`} className="text-sm font-medium underline-offset-4 hover:underline">
                        {l.title}
                      </Link>
                      <span className="text-xs text-muted-foreground">{l.ownerName}</span>
                      {l.summary || l.excerpt ? <p className="line-clamp-2 text-sm text-muted-foreground">{l.summary ?? l.excerpt}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Articles, books and notes linked to this goal appear here. Link them from the Library or above.</p>
              )}
            </TabsContent>
            <TabsContent value="story" className="flex flex-col gap-4 pt-2">
              {story.saved ? (
                <article className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <AiLabel model={story.saved.model} generatedAt={story.saved.generatedAt} when={fmt(story.saved.generatedAt)} />
                    {story.saved.stale ? <span>The journal changed since this was written.</span> : null}
                  </div>
                  <h2 className="text-h3 font-semibold">{story.saved.headline}</h2>
                  {story.saved.paragraphs.map((p, i) => (
                    <div key={i} className="flex flex-col gap-1">
                      <p className="text-sm leading-relaxed">{p.text}</p>
                      {p.evidence.length ? (
                        <p className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                          <span>Evidence:</span>
                          {p.evidence.map((e) =>
                            e.href ? (
                              <Link key={e.id} href={e.href} className="underline underline-offset-4">
                                {e.label}
                              </Link>
                            ) : (
                              <span key={e.id}>{e.label}</span>
                            ),
                          )}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </article>
              ) : null}
              {!story.saved || story.saved.stale ? (
                <div className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
                  <p className="font-medium">From the journal</p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {story.rules.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {story.canGenerate && !archived ? (
                <div>
                  <StoryButton slug={slug} goalId={g.id} label={story.saved ? "Regenerate story" : "Write the story with AI"} />
                </div>
              ) : null}
              <p className="text-xs text-muted-foreground">The story uses only updates, milestones and linked work that everyone who can see this goal may see. Each paragraph shows its evidence.</p>
            </TabsContent>
          </Tabs>

          <SectionCard title="Progress history" icon={LineChartIcon} description="From published updates. Past points never change.">
            <ProgressHistoryChart label={g.title} points={chrono.map((u) => ({ at: u.publishedAt.toISOString(), progress: u.progress, when: formatDate(u.publishedAt, workspace.dateFormat, workspace.timezone) }))} />
            <div className="mt-4 flex flex-col gap-2">
              <p className="text-sm font-medium">Confidence trail</p>
              <ConfidenceTrail points={chrono.filter((u) => u.confidence).map((u) => ({ id: u.id, confidence: u.confidence!, when: formatDate(u.publishedAt, workspace.dateFormat, workspace.timezone) }))} />
            </div>
          </SectionCard>
        </div>

        <aside className="flex flex-col gap-6" aria-label="Goal details">
          {children.length || data.canAddChild ? (
            <SectionCard title="Key results" icon={FlagIcon}>
              {children.length ? (
                <ul className="flex flex-col gap-3">
                  {children.map((c) => (
                    <li key={c.id} className="flex flex-col gap-1">
                      <Link href={`/w/${slug}/goals/${c.id}`} className="text-sm font-medium underline-offset-4 hover:underline">
                        {c.title}
                        {c.archivedAt ? " (archived)" : ""}
                      </Link>
                      <GoalProgress value={c.progress} label={c.title} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No key results yet.</p>
              )}
            </SectionCard>
          ) : null}
          <SectionCard title="Milestones" icon={CalendarClockIcon}>
            <div className="flex flex-col gap-3">
              {milestones.length ? (
                <ul className="flex flex-col gap-2">
                  {milestones.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 text-sm">
                      {data.canManage ? (
                        <GoalOp slug={slug} goalId={g.id} op={m.doneAt ? "milestone.undone" : "milestone.done"} target={m.id} variant="ghost">
                          <CheckIcon className={m.doneAt ? "text-success" : "text-muted-foreground"} aria-hidden />
                          <span className="sr-only">{m.doneAt ? `Mark ${m.title} not done` : `Mark ${m.title} done`}</span>
                        </GoalOp>
                      ) : (
                        <CheckIcon className={m.doneAt ? "size-4 text-success" : "size-4 text-muted-foreground"} aria-label={m.doneAt ? "Done" : "Not done"} />
                      )}
                      <span className={m.doneAt ? "flex-1 text-muted-foreground line-through" : "flex-1"}>{m.title}</span>
                      {m.dueOn ? <span className="text-xs text-muted-foreground">{m.dueOn}</span> : null}
                      {data.canManage ? (
                        <GoalOp slug={slug} goalId={g.id} op="milestone.delete" target={m.id} variant="ghost">
                          <Trash2Icon aria-hidden />
                          <span className="sr-only">Delete {m.title}</span>
                        </GoalOp>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No milestones.</p>
              )}
              {data.canManage && !archived ? <MilestoneForm slug={slug} goalId={g.id} /> : null}
            </div>
          </SectionCard>
          <SectionCard title="People" icon={UsersIcon}>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Contributors (can post updates)</dt>
                <dd className="flex flex-col gap-1">
                  {contributors.length
                    ? contributors.map((p) => (
                        <span key={p.memberId} className="flex items-center gap-2">
                          {p.username ? <Link href={`/w/${slug}/people/${p.username}`} className="flex-1 hover:underline">{p.name}</Link> : <span className="flex-1">{p.name}</span>}
                          {data.canManage ? (
                            <GoalOp slug={slug} goalId={g.id} op="person.remove" target={p.memberId} variant="ghost">
                              Remove<span className="sr-only"> {p.name}</span>
                            </GoalOp>
                          ) : null}
                        </span>
                      ))
                    : "None"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Followers</dt>
                <dd>{followers.length ? followers.map((p) => p.name).join(", ") : "None yet"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Stakeholder teams</dt>
                <dd>{stakeholders.length ? stakeholders.map((s) => s.name).join(", ") : "None"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Update reminders</dt>
                <dd>
                  {CADENCE_LABELS[g.cadence]}
                  {g.nextUpdateDue ? ` · next ${g.nextUpdateDue}` : ""}
                </dd>
              </div>
            </dl>
            {data.canManage && opts ? (
              <div className="mt-4 flex flex-col gap-4 border-t pt-4">
                <GoalPick
                  slug={slug}
                  goalId={g.id}
                  op="contributor.add"
                  label="Add a contributor"
                  button="Add"
                  empty="Everyone is already on this goal."
                  options={opts.people.filter((p) => p.memberId !== g.ownerMemberId && !contributors.some((c) => c.memberId === p.memberId)).map((p) => ({ id: p.memberId, label: p.name }))}
                />
                {opts.allTeams.length ? <StakeholderForm slug={slug} goalId={g.id} teams={opts.allTeams.filter((t) => t.id !== g.teamId)} selected={stakeholders.map((s) => s.id)} /> : null}
              </div>
            ) : null}
          </SectionCard>
          <SectionCard title="Activity" icon={ActivityIcon}>
            <p className="text-sm text-muted-foreground">
              Created {fmt(g.createdAt)}
              {g.lastUpdateAt ? `. Last update ${fmt(g.lastUpdateAt)}.` : "."}
            </p>
          </SectionCard>
        </aside>
      </div>
      <Discussion actor={actor} slug={slug} type="goal" id={g.id} dateFormat={workspace.dateFormat} timezone={workspace.timezone} />
    </>
  );
}

export default function GoalPage(props: PageProps<"/w/[workspace]/goals/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Goal params={props.params} />
    </Suspense>
  );
}
