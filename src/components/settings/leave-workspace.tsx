"use client";

import { LogOutIcon } from "lucide-react";
import { useActionState } from "react";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/server/errors";
import { leaveWorkspaceAction } from "@/server/workspaces/actions";

export function LeaveWorkspaceButton({ slug, name }: { slug: string; name: string }) {
  const [state, action] = useActionState<ActionResult, FormData>(leaveWorkspaceAction, {});
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive">
          <LogOutIcon data-icon="inline-start" />
          Leave {name}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form action={action} className="flex flex-col gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave {name}?</AlertDialogTitle>
            <AlertDialogDescription>You lose access straight away. The last owner can&apos;t leave until someone else is an owner.</AlertDialogDescription>
          </AlertDialogHeader>
          <WorkspaceField slug={slug} />
          <FormError error={state.error} />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Stay</AlertDialogCancel>
            <PendingButton variant="destructive" pendingLabel="Leaving…">
              Leave workspace
            </PendingButton>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
