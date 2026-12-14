import { InboxIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RetryButton } from "@/components/channels/channel-forms";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/time";
import { notFound } from "next/navigation";
import { can } from "@/server/authz/policy";
import { deliveryProblems } from "@/server/channels/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Delivery problems" };

const channelLabel: Record<string, string> = { email: "Email", slack: "Slack", teams: "Microsoft Teams", push: "Browser push" };
const statusLabel: Record<string, string> = { failed: "Failed", dead: "Gave up", queued: "Retrying" };

async function Deliveries({ params }: { params: PageProps<"/w/[workspace]/settings/deliveries">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  if (!can(actor.role, "workspace.update")) notFound();
  const rows = await deliveryProblems(actor);
  return (
    <SectionCard
      title="Delivery problems"
      icon={InboxIcon}
      description="Email, Slack and Teams messages from the last 30 days that failed, gave up after 4 tries, or are waiting to retry. Everything here is still in each person's notification centre."
    >
      {rows.length ? (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Message</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Why</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.kind}-${r.id}`}>
                  <TableCell className="max-w-64 whitespace-normal">
                    <span className="line-clamp-2">{r.title}</span>
                    <span className="block text-xs text-muted-foreground">{formatDate(r.updatedAt, workspace.dateFormat, workspace.timezone, { withTime: true })}</span>
                  </TableCell>
                  <TableCell>
                    {r.who}
                    <span className="block text-xs text-muted-foreground">{channelLabel[r.channel] ?? r.channel}</span>
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.status === "queued" ? "attention" : "destructive"}>{statusLabel[r.status] ?? r.status}</Badge>
                    <span className="block text-xs text-muted-foreground">
                      {r.attempts} {r.attempts === 1 ? "try" : "tries"}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-72 whitespace-normal text-sm">{r.reason ?? "No reason recorded"}</TableCell>
                  <TableCell className="text-right">{r.status !== "queued" ? <RetryButton slug={slug} kind={r.kind} id={r.id} /> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No delivery problems in the last 30 days.</p>
      )}
    </SectionCard>
  );
}

export default function DeliveriesPage(props: PageProps<"/w/[workspace]/settings/deliveries">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Deliveries params={props.params} />
    </Suspense>
  );
}
