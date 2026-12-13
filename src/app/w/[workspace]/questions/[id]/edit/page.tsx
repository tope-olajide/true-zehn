import { RepeatIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuestionForm } from "@/components/standing/question-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { getQuestion } from "@/server/standing/service";
import { questionFormOptions } from "@/server/standing/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Edit standing question" };

async function EditQuestion({ params }: { params: PageProps<"/w/[workspace]/questions/[id]/edit">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor } = await requireWorkspace(slug);
  const data = await getQuestion(actor, id).catch(() => null);
  if (!data?.isOwner) notFound();
  const { teams, projects } = await questionFormOptions(actor);
  const q = data.q;
  return (
    <>
      <PageHeader title="Edit standing question" />
      <SectionCard title="Question" icon={RepeatIcon}>
        <QuestionForm
          slug={slug}
          teams={teams}
          projects={projects}
          d={{
            questionId: q.id,
            question: q.question,
            presetId: q.presetId ?? "",
            teamId: q.scope.teamId ?? "",
            projectId: q.scope.projectId ?? "",
            types: q.scope.types.join(","),
            visibility: q.visibility,
            kind: q.kind,
            time: q.time,
            days: q.days,
            timeZone: q.timeZone,
            meetingDay: q.oneOnOne?.weekday ?? 1,
            meetingTime: q.oneOnOne?.time ?? "10:00",
            leadMinutes: q.oneOnOne?.leadMinutes ?? 60,
            inBrief: q.inBrief,
            enabled: Boolean(q.enabled),
          }}
        />
      </SectionCard>
    </>
  );
}

export default function EditQuestionPage(props: PageProps<"/w/[workspace]/questions/[id]/edit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditQuestion params={props.params} />
    </Suspense>
  );
}
