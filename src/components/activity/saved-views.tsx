"use client";

import { BookmarkPlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { deleteViewAction, saveViewAction } from "@/server/activity/feed-actions";
import type { ActionResult } from "@/server/errors";

export function SavedViews({ slug, views, currentQuery }: { slug: string; views: { id: string; name: string; query: string }[]; currentQuery: string }) {
  const [saveState, save] = useActionState<ActionResult, FormData>(saveViewAction, {});
  const [delState, del] = useActionState<ActionResult, FormData>(deleteViewAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (saveState.ok) {
      toast.success("View saved");
      form.current?.reset();
    }
  }, [saveState]);
  useEffect(() => {
    if (delState.error) toast.error(delState.error);
  }, [delState]);
  return (
    <div className="flex flex-col gap-3">
      {views.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Saved views">
          {views.map((v) => (
            <li key={v.id} className="flex items-center rounded-md border">
              <Button asChild variant={v.query === currentQuery ? "secondary" : "ghost"} size="sm" className="rounded-r-none">
                <Link href={`/w/${slug}/activity${v.query ? `?${v.query}` : ""}`} aria-current={v.query === currentQuery ? "page" : undefined}>
                  {v.name}
                </Link>
              </Button>
              <form action={del}>
                <WorkspaceField slug={slug} />
                <input type="hidden" name="id" value={v.id} />
                <PendingButton variant="ghost" size="icon-sm" className="rounded-l-none" aria-label={`Delete saved view ${v.name}`}>
                  <XIcon />
                </PendingButton>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
      {currentQuery ? (
        <form ref={form} action={save} className="flex items-end gap-2">
          <WorkspaceField slug={slug} />
          <input type="hidden" name="query" value={currentQuery} />
          <div className="flex-1">
            <TextField name="name" label="Save these filters as" placeholder="e.g. Platform decisions" maxLength={40} error={saveState.fieldErrors?.name ?? saveState.error} />
          </div>
          <PendingButton variant="outline">
            <BookmarkPlusIcon data-icon="inline-start" />
            Save view
          </PendingButton>
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">Apply some filters to save them as a view.</p>
      )}
    </div>
  );
}
