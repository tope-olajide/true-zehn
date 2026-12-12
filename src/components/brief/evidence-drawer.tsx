"use client";

import { CheckCircle2Icon, ExternalLinkIcon, LinkIcon, RotateCcwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { SourceBadge, VisibilityBadge } from "@/components/shared/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { evidenceAction } from "@/server/activity/actions";
import { KIND_LABELS } from "@/server/activity/schema";
import { formatDate } from "@/lib/time";

type Evidence = NonNullable<Awaited<ReturnType<typeof evidenceAction>>>;

/**
 * EvidenceDrawer: the record behind a brief item and why it was ranked there. The record loads
 * when the drawer opens, so the brief itself stays light.
 */
export function EvidenceDrawer({
  slug,
  activityId,
  reason,
  open,
  onOpenChange,
  dates,
  onResolve,
  allowResolve = true,
}: {
  slug: string;
  activityId: string;
  reason: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dates: { format: string; timeZone: string };
  onResolve: (op: "resolve" | "reopen") => void;
  allowResolve?: boolean;
}) {
  const [ev, setEv] = useState<Evidence | null | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    let live = true;
    evidenceAction(slug, activityId).then((r) => live && setEv(r));
    return () => {
      live = false;
    };
  }, [open, slug, activityId]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Why am I seeing this?</SheetTitle>
          <SheetDescription>{reason}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-6">
          {ev === undefined ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading evidence">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : ev === null ? (
            <p className="text-sm text-muted-foreground">This item no longer exists, or you can no longer see it.</p>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Evidence</p>
                <h3 className="text-lg font-semibold">{ev.title}</h3>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="outline">{KIND_LABELS[ev.kind]}</Badge>
                  <SourceBadge source={ev.source === "manual" || ev.source === "checkin" ? "manual" : "live"} label={ev.source === "manual" ? "Logged by hand" : ev.source === "checkin" ? "From a check-in" : ev.source} />
                  <VisibilityBadge visibility={ev.visibility} />
                  {ev.resolvedAt ? <Badge variant="success">Resolved</Badge> : null}
                </div>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">By</dt>
                <dd>
                  {ev.actorUsername ? (
                    <a className="underline-offset-4 hover:underline" href={`/w/${slug}/people/${ev.actorUsername}`}>
                      {ev.actorName}
                    </a>
                  ) : (
                    ev.actorName
                  )}
                </dd>
                <dt className="text-muted-foreground">When</dt>
                <dd>
                  <time dateTime={new Date(ev.occurredAt).toISOString()}>{formatDate(ev.occurredAt, dates.format, dates.timeZone, { withTime: true })}</time>
                </dd>
                {ev.teamName ? (
                  <>
                    <dt className="text-muted-foreground">Team</dt>
                    <dd>{ev.teamName}</dd>
                  </>
                ) : null}
                {ev.projectName ? (
                  <>
                    <dt className="text-muted-foreground">Project</dt>
                    <dd>{ev.projectName}</dd>
                  </>
                ) : null}
                {ev.assigneeName ? (
                  <>
                    <dt className="text-muted-foreground">{ev.kind === "blocker" ? "Waiting on" : "Owner"}</dt>
                    <dd>{ev.assigneeName}</dd>
                  </>
                ) : null}
                {ev.dueOn ? (
                  <>
                    <dt className="text-muted-foreground">Due</dt>
                    <dd>{ev.dueOn}</dd>
                  </>
                ) : null}
              </dl>
              {ev.body ? <p className="rounded-md border bg-muted/30 p-3 text-sm whitespace-pre-line">{ev.body}</p> : null}
              {ev.url ? (
                <Button asChild variant="outline" size="sm" className="self-start">
                  <a href={ev.url} target="_blank" rel="noreferrer noopener">
                    Open source
                    <ExternalLinkIcon data-icon="inline-end" />
                  </a>
                </Button>
              ) : null}
              {ev.links.length ? (
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Linked records</p>
                  <ul className="flex flex-col gap-1 text-sm">
                    {ev.links.map((l) => (
                      <li key={`${l.direction}-${l.id}`} className="flex items-center gap-2">
                        <LinkIcon className="size-3.5 text-muted-foreground" aria-hidden />
                        <span className="text-muted-foreground">{l.direction === "to" ? "Follows up on" : "Followed up by"}</span>
                        {l.title}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {ev.canResolve && allowResolve ? (
                <Button
                  variant={ev.resolvedAt ? "outline" : "default"}
                  size="sm"
                  className="self-start"
                  onClick={() => {
                    onResolve(ev.resolvedAt ? "reopen" : "resolve");
                    onOpenChange(false);
                  }}
                >
                  {ev.resolvedAt ? <RotateCcwIcon data-icon="inline-start" /> : <CheckCircle2Icon data-icon="inline-start" />}
                  {ev.resolvedAt ? "Reopen" : ev.kind === "blocker" ? "Mark unblocked" : "Mark done"}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
