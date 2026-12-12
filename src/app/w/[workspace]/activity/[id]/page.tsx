import { ExternalLinkIcon, LinkIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SourceBadge, VisibilityBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { KIND_LABELS } from "@/server/activity/schema";
import { getEvidence } from "@/server/activity/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Activity" };

/** A single record (deep-link target for notifications). Records you can't see look like missing pages. */
async function Record({ params }: { params: PageProps<"/w/[workspace]/activity/[id]">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ev = await getEvidence(actor, id);
  if (!ev) notFound();
  const when = formatDate(ev.occurredAt, workspace.dateFormat, workspace.timezone, { withTime: true });
  const sourceLabel = ev.source === "manual" ? "Logged by hand" : ev.source === "checkin" ? "From a check-in" : ev.source;
  return (
    <>
      <PageHeader
        title={ev.title}
        description={`${ev.actorName} · ${when}${ev.teamName ? ` · ${ev.teamName}` : ""}${ev.projectName ? ` · ${ev.projectName}` : ""}`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={`/w/${slug}/activity`}>All activity</Link>
          </Button>
        }
      />
      <div className="flex flex-wrap gap-1.5">
        <Badge variant="outline">{KIND_LABELS[ev.kind]}</Badge>
        <SourceBadge source={ev.source === "manual" || ev.source === "checkin" ? "manual" : "live"} label={sourceLabel} />
        <VisibilityBadge visibility={ev.visibility} />
        {ev.resolvedAt ? <Badge variant="success">Resolved</Badge> : null}
        {ev.assigneeName ? <Badge variant="outline">{ev.kind === "blocker" ? `Waiting on ${ev.assigneeName}` : `Owner: ${ev.assigneeName}`}</Badge> : null}
        {ev.dueOn ? <Badge variant="outline">Due {ev.dueOn}</Badge> : null}
      </div>
      <SectionCard title="Details">
        {ev.body ? <p className="whitespace-pre-line">{ev.body}</p> : <p className="text-sm text-muted-foreground">No details.</p>}
        {ev.url ? (
          <Button asChild variant="outline" size="sm" className="mt-4">
            <a href={ev.url} target="_blank" rel="noreferrer noopener">
              Open source <ExternalLinkIcon data-icon="inline-end" />
            </a>
          </Button>
        ) : null}
      </SectionCard>
      {ev.links.length ? (
        <SectionCard title="Linked records" icon={LinkIcon}>
          <ul className="flex flex-col gap-1 text-sm">
            {ev.links.map((l) => (
              <li key={`${l.direction}-${l.id}`}>
                <span className="text-muted-foreground">{l.direction === "to" ? "Follows up on " : "Followed up by "}</span>
                <Link href={`/w/${slug}/activity/${l.id}`} className="underline-offset-4 hover:underline">
                  {l.title}
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
    </>
  );
}

export default function RecordPage(props: PageProps<"/w/[workspace]/activity/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Record params={props.params} />
    </Suspense>
  );
}
