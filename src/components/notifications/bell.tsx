"use client";

import { BellIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { bellAction, openAction, unreadAction } from "@/server/notifications/actions";

type Item = Awaited<ReturnType<typeof bellAction>>["items"][number];

function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/**
 * Notification bell (FR-079). The unread count refreshes on navigation, never on a timer, so an
 * idle tab doesn't keep the database awake. The list loads when the popover opens.
 */
export function NotificationBell({ slug }: { slug: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Item[] | null>(null);
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();

  useEffect(() => {
    let live = true;
    unreadAction(slug).then((n) => live && setUnread(n));
    return () => {
      live = false;
    };
  }, [slug, pathname]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    bellAction(slug).then((r) => {
      if (!live) return;
      setItems(r.items);
      setUnread(r.unread);
    });
    return () => {
      live = false;
    };
  }, [open, slug]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative">
          <BellIcon />
          {unread ? (
            <span aria-hidden className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] leading-4 font-semibold text-primary-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Link href={`/w/${slug}/settings/notifications`} className="text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setOpen(false)}>
            Preferences
          </Link>
        </div>
        {items === null ? (
          <div className="flex flex-col gap-2 p-3" aria-busy="true" aria-label="Loading notifications">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : items.length ? (
          <ul className="max-h-96 divide-y overflow-y-auto">
            {items.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={cn("flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent", !n.read && "bg-primary/5")}
                  onClick={() => start(() => openAction(slug, n.id))}
                >
                  <span className="flex items-center gap-2">
                    {!n.read ? <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
                    <span className="font-medium">{n.title}</span>
                  </span>
                  {n.body ? <span className="line-clamp-2 text-muted-foreground">{n.body}</span> : null}
                  <span className="text-xs text-muted-foreground">{ago(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">You&apos;re all caught up.</p>
        )}
        <div className="border-t px-3 py-2">
          <Link href={`/w/${slug}/notifications`} className="text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => setOpen(false)}>
            See all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
