import { BrainIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MemoryForm } from "@/components/memory/memory-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { getMemory } from "@/server/memory/service";
import { memoryFormOptions } from "@/server/memory/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Edit memory" };

async function EditMemory({ params }: { params: PageProps<"/w/[workspace]/memory/[id]/edit">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor } = await requireWorkspace(slug);
  const data = await getMemory(actor, id).catch(() => null);
  if (!data?.canManage) notFound();
  const opts = await memoryFormOptions(actor);
  const m = data.m;
  const teams = m.teamId && data.teamName && !opts.teams.some((t) => t.id === m.teamId) ? [...opts.teams, { id: m.teamId, label: data.teamName }] : opts.teams;
  return (
    <>
      <PageHeader title="Edit memory" description="Fix wording or details. To record a changed decision, use Replace instead, so the history stays." />
      <SectionCard title={m.title} icon={BrainIcon}>
        <MemoryForm
          slug={slug}
          teams={teams}
          projects={opts.projects}
          people={opts.people}
          evidence={null}
          d={{ memoryId: m.id, type: m.type, title: m.title, fields: m.fields, teamId: m.teamId ?? "", projectId: m.projectId ?? "", visibility: m.visibility, topics: m.topics.join(", "), decidedOn: m.decidedOn ?? "", reviewOn: m.reviewOn ?? "", ownerMemberId: m.ownerMemberId }}
        />
      </SectionCard>
    </>
  );
}

export default function EditMemoryPage(props: PageProps<"/w/[workspace]/memory/[id]/edit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditMemory params={props.params} />
    </Suspense>
  );
}
