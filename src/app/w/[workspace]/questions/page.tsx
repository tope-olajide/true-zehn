import { PlusIcon, RepeatIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { QuestionOp } from "@/components/standing/question-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatDate } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { describeSchedule } from "@/server/standing/rules";
import { listQuestions } from "@/server/standing/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Standing Questions" };

async function Questions({ params }: { params: PageProps<"/w/[workspace]/questions">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const rows = await listQuestions(actor);
  const mine = rows.filter((r) => r.subscribed);
  const others = rows.filter((r) => !r.subscribed);
  const canWrite = can(actor.role, "content.write");
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true });
  const Row = ({ r }: { r: (typeof rows)[number] }) => (
    <li className="flex flex-wrap items-start gap-3 p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link href={`/w/${slug}/questions/${r.id}`} className="font-medium underline-offset-4 hover:underline">
          {r.question}
        </Link>
        <p className="text-xs text-muted-foreground">
          {describeSchedule(r)}
          {r.enabled ? (r.nextRunAt ? ` · next ${fmt(r.nextRunAt)}` : "") : " · paused"}
          {r.isOwner ? "" : ` · asked by ${r.ownerName}`}
        </p>
      </div>
      {r.visibility !== "private" ? <Badge variant="muted">{r.visibility === "team" ? "Team" : "Workspace"}</Badge> : null}
      {!r.subscribed ? (
        <QuestionOp slug={slug} questionId={r.id} op="subscribe">
          Subscribe
        </QuestionOp>
      ) : null}
    </li>
  );
  return (
    <>
      <PageHeader
        title="Standing Questions"
        description="Questions Zehn answers on a schedule or before your 1:1, from what you can see at that moment, with what's new since last time."
        actions={
          canWrite ? (
            <Button asChild size="sm">
              <Link href={`/w/${slug}/questions/new`}>
                <PlusIcon data-icon="inline-start" />
                New standing question
              </Link>
            </Button>
          ) : null
        }
      />
      {mine.length ? (
        <SectionCard title="Your questions" icon={RepeatIcon}>
          <ul className="flex flex-col divide-y">
            {mine.map((r) => (
              <Row key={r.id} r={r} />
            ))}
          </ul>
        </SectionCard>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RepeatIcon />
            </EmptyMedia>
            <EmptyTitle>No standing questions yet</EmptyTitle>
            <EmptyDescription>Ask once, get answers every week: blockers each morning, decisions on Fridays, a summary before your 1:1.</EmptyDescription>
          </EmptyHeader>
          {canWrite ? (
            <EmptyContent>
              <Button asChild size="sm">
                <Link href={`/w/${slug}/questions/new`}>New standing question</Link>
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      )}
      {others.length ? (
        <SectionCard title="Shared by teammates" icon={RepeatIcon} description="Subscribe to get your own answers, built from what you can see.">
          <ul className="flex flex-col divide-y">
            {others.map((r) => (
              <Row key={r.id} r={r} />
            ))}
          </ul>
        </SectionCard>
      ) : null}
    </>
  );
}

export default function QuestionsPage(props: PageProps<"/w/[workspace]/questions">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Questions params={props.params} />
    </Suspense>
  );
}
