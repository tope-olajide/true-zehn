import { RepeatIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuestionForm } from "@/components/standing/question-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { can } from "@/server/authz/policy";
import { PRESETS } from "@/server/standing/rules";
import { questionFormOptions } from "@/server/standing/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "New standing question" };

async function NewQuestion({ params, searchParams }: { params: PageProps<"/w/[workspace]/questions/new">["params"]; searchParams: PageProps<"/w/[workspace]/questions/new">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor } = await requireWorkspace(slug);
  if (!can(actor.role, "content.write")) notFound();
  const { teams, projects, tz } = await questionFormOptions(actor);
  const preset = PRESETS.find((p) => p.id === sp.preset) ?? null;
  const asked = typeof sp.q === "string" ? sp.q.slice(0, 300) : "";
  return (
    <>
      <PageHeader title="New standing question" description="Zehn answers it on your schedule and tells you what changed since last time." />
      <SectionCard title="Question" icon={RepeatIcon}>
        <QuestionForm
          slug={slug}
          teams={teams}
          projects={projects}
          d={{
            question: asked || preset?.question || "",
            presetId: preset?.id ?? "",
            teamId: teams.length === 1 ? teams[0].id : "",
            projectId: "",
            types: preset?.types.join(",") ?? "",
            visibility: "private",
            kind: preset?.kind ?? "schedule",
            time: preset?.time ?? "09:00",
            days: preset?.days.length ? preset.days : [1, 2, 3, 4, 5],
            timeZone: tz,
            meetingDay: 1,
            meetingTime: "10:00",
            leadMinutes: 60,
            inBrief: true,
            enabled: true,
          }}
        />
      </SectionCard>
    </>
  );
}

export default function NewQuestionPage(props: PageProps<"/w/[workspace]/questions/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewQuestion params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
