import { TargetIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GoalForm } from "@/components/goals/goal-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { getGoal } from "@/server/goals/service";
import { goalFormOptions } from "@/server/goals/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Edit goal" };

async function EditGoal({ params }: { params: PageProps<"/w/[workspace]/goals/[id]/edit">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor } = await requireWorkspace(slug);
  const data = await getGoal(actor, id).catch(() => null);
  if (!data?.canManage) notFound();
  const { people, teams } = await goalFormOptions(actor);
  const g = data.goal;
  const teamList = g.teamId && g.teamName && !teams.some((t) => t.id === g.teamId) ? [...teams, { id: g.teamId, name: g.teamName }] : teams;
  return (
    <>
      <PageHeader title="Edit goal" description={g.title} />
      <SectionCard title="Goal" icon={TargetIcon}>
        <GoalForm
          slug={slug}
          people={people}
          teams={teamList}
          parent={data.ancestors.length ? { id: data.ancestors[data.ancestors.length - 1].id, title: data.ancestors[data.ancestors.length - 1].title, depth: g.depth - 1 } : null}
          d={{
            goalId: g.id,
            title: g.title,
            description: g.description ?? "",
            type: g.type,
            ownerMemberId: g.ownerMemberId,
            teamId: g.teamId ?? "",
            visibility: g.visibility,
            progressMode: g.progressMode,
            startValue: g.startValue?.toString() ?? "",
            targetValue: g.targetValue?.toString() ?? "",
            unit: g.unit ?? "",
            startDate: g.startDate ?? "",
            dueDate: g.dueDate ?? "",
            cadence: g.cadence,
          }}
        />
      </SectionCard>
    </>
  );
}

export default function EditGoalPage(props: PageProps<"/w/[workspace]/goals/[id]/edit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditGoal params={props.params} />
    </Suspense>
  );
}
