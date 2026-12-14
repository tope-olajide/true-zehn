import { ListTreeIcon, PlusIcon, TargetIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GoalProgress, GoalStatusBadge, RiskFlag } from "@/components/goals/goal-bits";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { can } from "@/server/authz/policy";
import { goalStatuses } from "@/server/db/schema/goals";
import { buildGoalTree, STATUS_LABELS } from "@/server/goals/rules";
import { listGoals, type GoalListRow, type GoalScope } from "@/server/goals/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Goal Journals" };

const TYPE_LABEL = { objective: "Objective", key_result: "Key result", goal: "Goal" } as const;

function Row({ slug, g, level = 0 }: { slug: string; g: GoalListRow; level?: number }) {
  return (
    <li className="flex flex-col gap-1.5 py-3" style={{ paddingLeft: `${level * 1.25}rem` }}>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/w/${slug}/goals/${g.id}`} className="font-medium underline-offset-4 hover:underline">
          {g.title}
        </Link>
        <Badge variant="outline">{TYPE_LABEL[g.type]}</Badge>
        <GoalStatusBadge status={g.status} />
        <RiskFlag risk={g.risk} compact />
      </div>
      <div className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,16rem)_1fr]">
        <GoalProgress value={g.progress} label={g.title} />
        <p className="text-xs text-muted-foreground">
          {g.ownerName}
          {g.teamName ? ` · ${g.teamName}` : ""}
          {g.dueDate ? ` · due ${g.dueDate}` : ""}
          {g.nextUpdateDue && g.status !== "done" ? ` · next update ${g.nextUpdateDue}` : ""}
        </p>
      </div>
    </li>
  );
}

async function Goals({ params, searchParams }: { params: PageProps<"/w/[workspace]/goals">["params"]; searchParams: PageProps<"/w/[workspace]/goals">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor } = await requireWorkspace(slug);
  const scope: GoalScope = sp.scope === "team" || sp.scope === "all" ? sp.scope : "mine";
  const view = sp.view === "tree" ? "tree" : "status";
  const archived = sp.archived === "1";
  const rows = await listGoals(actor, scope, archived);
  const canWrite = can(actor.role, "content.write");
  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ scope, view, archived: archived ? "1" : undefined, ...p }).filter(([, v]) => v && v !== "mine" && v !== "status") as [string, string][]);
    return `/w/${slug}/goals${q.size ? `?${q}` : ""}`;
  };
  const tabs: [GoalScope, string][] = [
    ["mine", "My goals"],
    ["team", "My teams"],
    ["all", "All I can see"],
  ];
  return (
    <>
      <PageHeader
        title="Goal Journals"
        description="Goals and OKRs with their story: every update, the work behind it, and how confident the owner is."
        actions={
          canWrite ? (
            <Button asChild size="sm">
              <Link href={`/w/${slug}/goals/new`}>
                <PlusIcon data-icon="inline-start" />
                New goal
              </Link>
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Which goals" className="flex flex-wrap gap-1">
          {tabs.map(([k, l]) => (
            <Button key={k} asChild size="sm" variant={scope === k ? "secondary" : "ghost"}>
              <Link href={href({ scope: k })} aria-current={scope === k ? "page" : undefined}>
                {l}
              </Link>
            </Button>
          ))}
        </nav>
        <div className="flex flex-wrap gap-1">
          <Button asChild size="sm" variant={view === "tree" ? "secondary" : "ghost"}>
            <Link href={href({ view: view === "tree" ? "status" : "tree" })} aria-pressed={undefined}>
              <ListTreeIcon data-icon="inline-start" />
              {view === "tree" ? "Group by status" : "Tree view"}
            </Link>
          </Button>
          <Button asChild size="sm" variant={archived ? "secondary" : "ghost"}>
            <Link href={href({ archived: archived ? undefined : "1" })}>{archived ? "Show active" : "Show archived"}</Link>
          </Button>
        </div>
      </div>
      {!rows.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TargetIcon />
            </EmptyMedia>
            <EmptyTitle>{archived ? "No archived goals" : scope === "mine" ? "No goals yet" : "No goals here yet"}</EmptyTitle>
            <EmptyDescription>
              {archived ? "Archived goals keep their journal and appear here." : "Add a goal or an objective with key results. Updates, linked work and confidence build its journal over time."}
            </EmptyDescription>
          </EmptyHeader>
          {canWrite && !archived ? (
            <EmptyContent>
              <Button asChild size="sm">
                <Link href={`/w/${slug}/goals/new`}>New goal</Link>
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : view === "tree" ? (
        <SectionCard title="Goal tree" icon={ListTreeIcon} description="Objectives with their key results, up to three levels.">
          <ul className="flex flex-col divide-y">
            {buildGoalTree(rows).map((g) => (
              <Row key={g.id} slug={slug} g={g} level={g.level} />
            ))}
          </ul>
        </SectionCard>
      ) : (
        goalStatuses
          .map((s) => [s, rows.filter((g) => g.status === s)] as const)
          .filter(([, list]) => list.length)
          .map(([s, list]) => (
            <SectionCard key={s} title={`${STATUS_LABELS[s]} (${list.length})`} icon={TargetIcon} className={cn(s === "done" && "opacity-90")}>
              <ul className="flex flex-col divide-y">
                {list.map((g) => (
                  <Row key={g.id} slug={slug} g={g} />
                ))}
              </ul>
            </SectionCard>
          ))
      )}
    </>
  );
}

export default function GoalsPage(props: PageProps<"/w/[workspace]/goals">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Goals params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
