import { AwardIcon, ColumnsIcon, HistoryIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatDate } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { periodLabel } from "@/server/recaps/rules";
import { listRecaps } from "@/server/recaps/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Recaps" };

async function Recaps({ params }: { params: PageProps<"/w/[workspace]/recaps">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const rows = await listRecaps(actor);
  const canWrite = can(actor.role, "content.write");
  return (
    <>
      <PageHeader
        title="Recaps"
        description="What happened over a day, week, month, quarter or year: measured numbers, the moments behind them, and a story that cites them."
        actions={
          canWrite ? (
            <div className="flex flex-wrap gap-2">
              {rows.length > 1 ? (
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/w/${slug}/recaps/compare`}>
                    <ColumnsIcon data-icon="inline-start" />
                    Compare
                  </Link>
                </Button>
              ) : null}
              <Button asChild size="sm" variant="outline">
                <Link href={`/w/${slug}/recaps/contribution`}>
                  <AwardIcon data-icon="inline-start" />
                  Contribution record
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href={`/w/${slug}/recaps/new`}>
                  <PlusIcon data-icon="inline-start" />
                  New recap
                </Link>
              </Button>
            </div>
          ) : null
        }
      />
      {rows.length ? (
        <SectionCard title="History" icon={HistoryIcon}>
          <ul className="flex flex-col divide-y">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2.5">
                <Link href={`/w/${slug}/recaps/${r.id}`} className="min-w-48 flex-1 font-medium underline-offset-4 hover:underline">
                  {r.title}
                </Link>
                {r.kind === "contribution" ? <Badge variant="info">Contribution record</Badge> : null}
                {r.status === "insufficient" ? <Badge variant="muted">Not much happened</Badge> : null}
                {r.sharedAt && r.createdByMemberId === actor.memberId ? <Badge variant="muted">Shared by link</Badge> : null}
                <Badge variant="muted">{r.audience === "private" ? "Only me" : r.audience === "team" ? "Team" : "Workspace"}</Badge>
                <span className="text-xs text-muted-foreground">
                  {periodLabel(r.period)} · {r.createdByMemberId === actor.memberId ? "you" : r.by} · {formatDate(r.generatedAt, workspace.dateFormat, workspace.timezone)}
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HistoryIcon />
            </EmptyMedia>
            <EmptyTitle>No recaps yet</EmptyTitle>
            <EmptyDescription>Make one for this week or month. You can also turn on a weekly recap in Settings → Morning routine.</EmptyDescription>
          </EmptyHeader>
          {canWrite ? (
            <EmptyContent>
              <Button asChild size="sm">
                <Link href={`/w/${slug}/recaps/new`}>New recap</Link>
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      )}
    </>
  );
}

export default function RecapsPage(props: PageProps<"/w/[workspace]/recaps">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Recaps params={props.params} />
    </Suspense>
  );
}
