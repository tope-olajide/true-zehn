import { TargetIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GoalForm } from "@/components/goals/goal-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { can } from "@/server/authz/policy";
import { actorToday } from "@/server/checkins/service";
import { getGoal } from "@/server/goals/service";
import { goalFormOptions } from "@/server/goals/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "New goal" };

async function NewGoal({ params, searchParams }: { params: PageProps<"/w/[workspace]/goals/new">["params"]; searchParams: PageProps<"/w/[workspace]/goals/new">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor } = await requireWorkspace(slug);
  if (!can(actor.role, "content.write")) notFound();
  const parentId = typeof sp.parent === "string" && /^[0-9a-f-]{36}$/.test(sp.parent) ? sp.parent : null;
  const parent = parentId ? await getGoal(actor, parentId).catch(() => null) : null;
  if (parentId && !parent?.canAddChild) notFound();
  const [{ people, teams }, { today }] = await Promise.all([goalFormOptions(actor), actorToday(actor)]);
  const p = parent?.goal;
  return (
    <>
      <PageHeader title={p ? `Add to “${p.title}”` : "New goal"} description={p ? "Key results say how you'll know the objective is met. Make them measurable where you can." : "A goal or an objective (OKR). You can add key results to an objective after creating it."} />
      <SectionCard title={p ? "Key result" : "Goal"} icon={TargetIcon}>
        <GoalForm
          slug={slug}
          people={people}
          teams={teams}
          parent={p ? { id: p.id, title: p.title, depth: p.depth } : null}
          d={{
            title: "",
            description: "",
            type: p ? "key_result" : "goal",
            ownerMemberId: actor.memberId,
            teamId: p?.teamId ?? teams[0]?.id ?? "",
            visibility: p?.visibility ?? (teams.length ? "team" : "workspace"),
            progressMode: p ? "metric" : "manual",
            startValue: "",
            targetValue: "",
            unit: "",
            startDate: p?.startDate ?? today,
            dueDate: p?.dueDate ?? "",
            cadence: p?.cadence ?? "weekly",
          }}
        />
      </SectionCard>
    </>
  );
}

export default function NewGoalPage(props: PageProps<"/w/[workspace]/goals/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewGoal params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
