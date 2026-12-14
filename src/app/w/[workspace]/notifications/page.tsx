import { BellIcon, SettingsIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MarkReadButton } from "@/components/notifications/controls";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { deliveriesFor, isCategory, listNotifications, unreadCount } from "@/server/notifications/service";
import { CATEGORIES, CHANNEL_LABELS, type Channel } from "@/server/notifications/types";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Notifications" };

const statusLabel: Record<string, string> = { sent: "Delivered", queued: "Queued", digest: "In digest", suppressed: "Not sent", failed: "Failed", dead: "Gave up" };

async function Notifications({ params, searchParams }: { params: PageProps<"/w/[workspace]/notifications">["params"]; searchParams: PageProps<"/w/[workspace]/notifications">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const category = isCategory(sp.category) ? sp.category : null;
  const unreadOnly = sp.unread === "1";
  const before = typeof sp.before === "string" && !Number.isNaN(Date.parse(sp.before)) ? new Date(sp.before) : null;
  const [list, unread] = await Promise.all([listNotifications(actor, { category, unread: unreadOnly, before }), unreadCount(actor)]);
  const deliveries = await deliveriesFor(list.items.map((n) => n.id));
  const base = `/w/${slug}/notifications`;
  const href = (o: { category?: string | null; unread?: boolean }) => {
    const q = new URLSearchParams();
    const c = o.category === undefined ? category : o.category;
    const u = o.unread === undefined ? unreadOnly : o.unread;
    if (c) q.set("category", c);
    if (u) q.set("unread", "1");
    return q.size ? `${base}?${q}` : base;
  };
  const last = list.items[list.items.length - 1];

  return (
    <>
      <PageHeader
        title="Notifications"
        description={`${unread} unread. Every notification links to the record it's about.`}
        actions={
          <>
            {unread ? <MarkReadButton slug={slug} id="all" read={false} /> : null}
            <Button asChild variant="outline" size="sm">
              <Link href={`/w/${slug}/settings/notifications`}>
                <SettingsIcon data-icon="inline-start" />
                Preferences
              </Link>
            </Button>
          </>
        }
      />
      <nav aria-label="Notification filters" className="flex flex-wrap gap-1">
        <Button asChild size="sm" variant={!category ? "secondary" : "ghost"}>
          <Link href={href({ category: null })} aria-current={!category ? "page" : undefined}>
            All categories
          </Link>
        </Button>
        {Object.entries(CATEGORIES).map(([k, v]) => (
          <Button key={k} asChild size="sm" variant={category === k ? "secondary" : "ghost"}>
            <Link href={href({ category: k })} aria-current={category === k ? "page" : undefined}>
              {v.label}
            </Link>
          </Button>
        ))}
        <Button asChild size="sm" variant={unreadOnly ? "secondary" : "ghost"}>
          <Link href={href({ unread: !unreadOnly })} aria-current={unreadOnly ? "page" : undefined}>
            Unread only
          </Link>
        </Button>
      </nav>
      {list.items.length ? (
        <ul className="flex flex-col gap-2">
          {list.items.map((n) => {
            const ds = deliveries.filter((d) => d.notificationId === n.id && d.channel !== "in_app");
            return (
              <li key={n.id} className={cn("flex items-start gap-3 rounded-lg border p-3", !n.readAt && "border-primary/40 bg-primary/5")}>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.readAt ? <Badge>Unread</Badge> : null}
                    <Badge variant="outline">{CATEGORIES[n.category as keyof typeof CATEGORIES]?.label ?? n.category}</Badge>
                    <Link href={n.href} className="font-medium underline-offset-4 hover:underline">
                      {n.title}
                    </Link>
                  </div>
                  {n.body ? <p className="text-sm text-muted-foreground">{n.body}</p> : null}
                  <p className="text-xs text-muted-foreground">
                    <time dateTime={n.createdAt.toISOString()}>{formatDate(n.createdAt, workspace.dateFormat, workspace.timezone, { withTime: true })}</time>
                    {n.quiet ? ` · arrived quietly (${n.quiet})` : ""}
                    {ds.map((d) => ` · ${CHANNEL_LABELS[d.channel as Channel] ?? d.channel}: ${statusLabel[d.status] ?? d.status}${d.reason ? ` (${d.reason})` : ""}`).join("")}
                  </p>
                </div>
                <MarkReadButton slug={slug} id={n.id} read={Boolean(n.readAt)} />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={BellIcon} title={unreadOnly || category ? "Nothing here" : "No notifications yet"} description="You'll hear about blockers waiting on you, action items, decisions in your teams, and more." />
      )}
      {list.hasMore && last ? (
        <Button asChild variant="outline" size="sm" className="self-start">
          <Link href={`${href({})}${href({}).includes("?") ? "&" : "?"}before=${encodeURIComponent(last.createdAt.toISOString())}`}>Older</Link>
        </Button>
      ) : null}
    </>
  );
}

export default function NotificationsPage(props: PageProps<"/w/[workspace]/notifications">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Notifications params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
