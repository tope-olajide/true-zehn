"use client";

import { LogInIcon, LogOutIcon, MoreHorizontalIcon, Trash2Icon, UserPlusIcon } from "lucide-react";
import { startTransition, useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ActionResult } from "@/server/errors";
import { deleteTeamAction, teamMembershipAction } from "@/server/teams/actions";

function useMembership(successMessage?: string) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(teamMembershipAction, {});
  useEffect(() => {
    if (state.ok && successMessage) toast.success(successMessage);
    if (state.error) toast.error(state.error);
  }, [state, successMessage]);
  return [state, action, pending] as const;
}

export function JoinLeaveButton({ slug, teamId, isMember, canJoin }: { slug: string; teamId: string; isMember: boolean; canJoin: boolean }) {
  const [, action] = useMembership(isMember ? "You left the team" : "You joined the team");
  if (!isMember && !canJoin) return null;
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="teamId" value={teamId} />
      <input type="hidden" name="op" value={isMember ? "leave" : "join"} />
      <PendingButton size="sm" variant={isMember ? "outline" : "default"} pendingLabel={isMember ? "Leaving…" : "Joining…"}>
        {isMember ? <LogOutIcon data-icon="inline-start" /> : <LogInIcon data-icon="inline-start" />}
        {isMember ? "Leave team" : "Join team"}
      </PendingButton>
    </form>
  );
}

export function AddTeamMemberForm({
  slug,
  teamId,
  candidates,
}: {
  slug: string;
  teamId: string;
  candidates: { memberId: string; name: string; username: string | null }[];
}) {
  const [state, action] = useMembership("Added to the team");
  const id = useId();
  const roleId = useId();
  if (!candidates.length) return <p className="text-sm text-muted-foreground">Everyone in the workspace is already on this team.</p>;
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="teamId" value={teamId} />
      <input type="hidden" name="op" value="add" />
      <Field className="flex-1" data-invalid={state.fieldErrors?.memberId ? true : undefined}>
        <FieldLabel htmlFor={id}>Add a person</FieldLabel>
        <NativeSelect id={id} name="memberId" defaultValue="">
          <NativeSelectOption value="">Choose someone</NativeSelectOption>
          {candidates.map((c) => (
            <NativeSelectOption key={c.memberId} value={c.memberId}>
              {c.name}
              {c.username ? ` (@${c.username})` : ""}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {state.fieldErrors?.memberId ? <FieldError>{state.fieldErrors.memberId}</FieldError> : null}
      </Field>
      <Field className="sm:w-36">
        <FieldLabel htmlFor={roleId}>As</FieldLabel>
        <NativeSelect id={roleId} name="role" defaultValue="member">
          <NativeSelectOption value="member">Member</NativeSelectOption>
          <NativeSelectOption value="lead">Lead</NativeSelectOption>
        </NativeSelect>
      </Field>
      <PendingButton variant="outline" pendingLabel="Adding…">
        <UserPlusIcon data-icon="inline-start" />
        Add
      </PendingButton>
    </form>
  );
}

/** Per-row menu for team leads and admins: promote, demote, remove. */
export function TeamMemberMenu({
  slug,
  teamId,
  memberId,
  name,
  teamRole,
  isSelf,
}: {
  slug: string;
  teamId: string;
  memberId: string;
  name: string;
  teamRole: "lead" | "member";
  isSelf: boolean;
}) {
  const [, action, pending] = useMembership("Team updated");
  const submit = (op: string) => {
    const fd = new FormData();
    fd.set("workspace", slug);
    fd.set("teamId", teamId);
    fd.set("memberId", memberId);
    fd.set("op", op);
    startTransition(() => action(fd));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Manage ${name}`} disabled={pending}>
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {teamRole === "member" ? (
          <DropdownMenuItem onSelect={() => submit("lead")}>Make team lead</DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => submit("member")}>Make regular member</DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onSelect={() => submit("remove")}>
          {isSelf ? "Leave team" : "Remove from team"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DeleteTeamButton({ slug, teamId, name, childCount }: { slug: string; teamId: string; name: string; childCount: number }) {
  const [state, action] = useActionState<ActionResult, FormData>(deleteTeamAction, {});
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" className="text-destructive">
          <Trash2Icon data-icon="inline-start" />
          Delete team
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form action={action} className="flex flex-col gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              People stay in the workspace; only the team goes.
              {childCount ? ` Its ${childCount} sub-team${childCount === 1 ? "" : "s"} move up one level.` : ""} This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <WorkspaceField slug={slug} />
          <input type="hidden" name="teamId" value={teamId} />
          <FormError error={state.error} />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
            <PendingButton variant="destructive" pendingLabel="Deleting…">
              Delete team
            </PendingButton>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
