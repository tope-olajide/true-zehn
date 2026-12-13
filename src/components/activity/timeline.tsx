"use client";

import { BotIcon, ExternalLinkIcon, PanelRightOpenIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EvidenceDrawer } from "@/components/brief/evidence-drawer";
import { SourceBadge, VisibilityBadge } from "@/components/shared/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KIND_LABELS } from "@/server/activity/schema";

export type TimelineItem = {
  id: string;
  kind: keyof typeof KIND_LABELS;
  title: string;
  actorName: string;
  isAgent: boolean;
  teamName: string | null;
  projectName: string | null;
  source: string;
  visibility: "private" | "team" | "workspace";
  url: string | null;
  time: string;
  iso: string;
  resolved: boolean;
};

const kindVariant: Record<TimelineItem["kind"], "success" | "info" | "destructive" | "outline" | "attention" | "secondary"> = {
  shipped: "success",
  decision: "info",
  blocker: "destructive",
  progress: "outline",
  plan: "secondary",
  action: "attention",
};

function sourceLabel(s: string): string {
  if (s === "manual") return "Logged by hand";
  if (s === "checkin") return "From a check-in";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Card({ item, slug, dates }: { item: TimelineItem; slug: string; dates: { format: string; timeZone: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-start gap-3 rounded-lg border p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={kindVariant[item.kind]}>{KIND_LABELS[item.kind]}</Badge>
          <Link href={`/w/${slug}/activity/${item.id}`} className="font-medium underline-offset-4 hover:underline">
            {item.title}
          </Link>
          {item.resolved ? <Badge variant="muted">Resolved</Badge> : null}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            {item.isAgent ? <BotIcon className="size-3.5" aria-label="Agent" /> : null}
            {item.actorName}
          </span>
          {item.teamName ? <span>· {item.teamName}</span> : null}
          {item.projectName ? <span>· {item.projectName}</span> : null}
          <span>
            · <time dateTime={item.iso}>{item.time}</time>
          </span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          <SourceBadge source={item.source === "manual" || item.source === "checkin" ? "manual" : "live"} label={sourceLabel(item.source)} />
          <VisibilityBadge visibility={item.visibility} />
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {item.url ? (
          <Button asChild variant="ghost" size="icon-sm" aria-label={`Open source for "${item.title}"`}>
            <a href={item.url} target="_blank" rel="noreferrer noopener">
              <ExternalLinkIcon />
            </a>
          </Button>
        ) : null}
        <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`Details for "${item.title}"`}>
          <PanelRightOpenIcon data-icon="inline-start" />
          Details
        </Button>
      </div>
      <EvidenceDrawer slug={slug} activityId={item.id} reason="The full record, its source, and linked records." open={open} onOpenChange={setOpen} dates={dates} onResolve={() => setOpen(false)} allowResolve={false} />
    </li>
  );
}

/** Activity timeline grouped by day (FR-027). The detail drawer shows the normalized record, never raw payloads. */
export function Timeline({ groups, slug, dates }: { groups: { day: string; items: TimelineItem[] }[]; slug: string; dates: { format: string; timeZone: string } }) {
  return (
    <div className="flex flex-col gap-6">
      {groups.map((g) => (
        <section key={g.day} aria-labelledby={`day-${g.day}`} className="flex flex-col gap-2">
          <h2 id={`day-${g.day}`} className="text-sm font-semibold text-muted-foreground">
            {g.day}
          </h2>
          <ul className="flex flex-col gap-2">
            {g.items.map((i) => (
              <Card key={i.id} item={i} slug={slug} dates={dates} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
