import { HistoryIcon, PencilIcon, PlusCircleIcon, RepeatIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { QuestionOp } from "@/components/standing/question-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { describeSchedule, diffSummary } from "@/server/standing/rules";
import { getQuestion } from "@/server/standing/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Standing question" };

function Cited({ text, cites, visible }: { text: string; cites: { ref: string; type: string; id: string }[]; visible: Map<string, { title: string; href: string }> }) {
  const parts = text.split(/(\[S\d{1,2}\])/g);
  return (
    <p className="text-sm leading-relaxed whitespace-pre-line">
      {parts.map((p, i) => {
        const m = /^\[(S\d{1,2})\]$/.exec(p);
        if (!m) return <Fragment key={i}>{p}</Fragment>;
        const c = cites.find((x) => x.ref === m[1]);
        const v = c ? visible.get(`${c.type}:${c.id}`) : undefined;
        return v ? (
          <Link key={i} href={v.href} title={v.title} className="mx-0.5 inline-flex -translate-y-0.5 rounded bg-primary/10 px-1 text-[0.7rem] font-medium text-primary hover:underline">
            {m[1].slice(1)}
            <span className="sr-only">: {v.title}</span>
          </Link>
        ) : (
          <sup key={i} className="text-muted-foreground">
            ·
          </sup>
        );
      })}
    </p>
  );
}

async function Question({ params }: { params: PageProps<"/w/[workspace]/questions/[id]">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const data = await getQuestion(actor, id).catch(() => null);
  if (!data) notFound();
  const { q, answers, visible } = data;
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true });
  return (
    <>
      <PageHeader
        title={q.question}
        description={`${describeSchedule(q)} (${q.timeZone})${q.enabled ? (q.nextRunAt ? ` · next ${fmt(q.nextRunAt)}` : "") : " · paused"} · ${data.subscribers} ${data.subscribers === 1 ? "subscriber" : "subscribers"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {data.subscribed ? (
              <QuestionOp slug={slug} questionId={q.id} op="answer-now">
                <SparklesIcon data-icon="inline-start" />
                Answer now
              </QuestionOp>
            ) : null}
            {data.isOwner ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/w/${slug}/questions/${q.id}/edit`}>
                  <PencilIcon data-icon="inline-start" />
                  Edit
                </Link>
              </Button>
            ) : null}
            <QuestionOp slug={slug} questionId={q.id} op={data.subscribed ? "unsubscribe" : "subscribe"} variant={data.subscribed ? "ghost" : "default"}>
              {data.subscribed ? "Unsubscribe" : "Subscribe"}
            </QuestionOp>
            {data.isOwner ? (
              <QuestionOp slug={slug} questionId={q.id} op="delete" variant="ghost" confirmText="Delete this question and every answer to it?">
                <Trash2Icon data-icon="inline-start" />
                Delete
              </QuestionOp>
            ) : null}
          </div>
        }
      />
      <SectionCard title="Your answers" icon={HistoryIcon} description="Each answer used only what you could see when it was delivered. Newest first.">
        {answers.length ? (
          <ol className="flex flex-col gap-4">
            {answers.map((a, i) => (
              <li key={a.id} className="flex flex-col gap-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <time dateTime={a.createdAt.toISOString()}>{fmt(a.createdAt)}</time>
                  {a.model ? <Badge variant="ai">AI-written · {a.model}</Badge> : <Badge variant="outline">From search</Badge>}
                  {a.status === "insufficient" ? <Badge variant="muted">Not enough evidence</Badge> : null}
                  {a.status === "unverified" ? <Badge variant="attention">Partly unverified</Badge> : null}
                  <span>{diffSummary(a.diff)}</span>
                </div>
                <Cited text={a.text} cites={a.citations} visible={visible} />
                {a.diff.added.length ? (
                  <div className="flex flex-col gap-1">
                    <p className="flex items-center gap-1.5 text-xs font-medium">
                      <PlusCircleIcon className="size-3.5 text-success" aria-hidden />
                      New since {i + 1 < answers.length ? "the previous answer" : "last time"}
                    </p>
                    <ul className="flex flex-col gap-0.5 pl-5 text-xs">
                      {a.diff.added.map((k) => {
                        const v = visible.get(k);
                        return v ? (
                          <li key={k} className="list-disc">
                            <Link href={v.href} className="underline-offset-4 hover:underline">
                              {v.title}
                            </Link>
                          </li>
                        ) : null;
                      })}
                    </ul>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">{data.subscribed ? "No answers yet. The first arrives at the next scheduled time, or use Answer now." : "Subscribe to get answers."}</p>
        )}
      </SectionCard>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <RepeatIcon className="size-3.5" aria-hidden />
        Answers are delivered as notifications in &ldquo;Briefs and reminders&rdquo;{q.inBrief ? " and appear in your Morning Brief" : ""}.
      </p>
    </>
  );
}

export default function QuestionPage(props: PageProps<"/w/[workspace]/questions/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Question params={props.params} />
    </Suspense>
  );
}
