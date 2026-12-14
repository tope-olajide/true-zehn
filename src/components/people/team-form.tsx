"use client";

import { PlusIcon } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/server/errors";
import { createTeamAction, updateTeamAction } from "@/server/teams/actions";

export type ParentOption = { id: string; label: string };

export type TeamFormDefaults = {
  id?: string;
  name: string;
  description: string | null;
  visibility: "open" | "private";
  parentTeamId: string | null;
};

function TeamFields({
  state,
  defaults,
  parents,
}: {
  state: ActionResult;
  defaults: TeamFormDefaults;
  parents: ParentOption[];
}) {
  const descId = useId();
  const visId = useId();
  const parentId = useId();
  const v = state.values;
  return (
    <FieldGroup>
      <TextField name="name" label="Team name" required defaultValue={v?.name ?? defaults.name} error={state.fieldErrors?.name} />
      <Field data-invalid={state.fieldErrors?.description ? true : undefined}>
        <FieldLabel htmlFor={descId}>What the team does (optional)</FieldLabel>
        <Textarea id={descId} name="description" rows={2} maxLength={280} defaultValue={v?.description ?? defaults.description ?? ""} />
        {state.fieldErrors?.description ? <FieldError>{state.fieldErrors.description}</FieldError> : null}
      </Field>
      <Field data-invalid={state.fieldErrors?.visibility ? true : undefined}>
        <FieldLabel htmlFor={visId}>Who can see it</FieldLabel>
        <NativeSelect id={visId} name="visibility" defaultValue={v?.visibility ?? defaults.visibility}>
          <NativeSelectOption value="open">Open: everyone in the workspace can see and join</NativeSelectOption>
          <NativeSelectOption value="private">Private: only its members and admins can see it</NativeSelectOption>
        </NativeSelect>
        <FieldDescription>Private teams and their members never appear to people outside them.</FieldDescription>
      </Field>
      <Field data-invalid={state.fieldErrors?.parentTeamId ? true : undefined}>
        <FieldLabel htmlFor={parentId}>Part of</FieldLabel>
        <NativeSelect id={parentId} name="parentTeamId" defaultValue={v?.parentTeamId ?? defaults.parentTeamId ?? ""}>
          <NativeSelectOption value="">No parent (top level)</NativeSelectOption>
          {parents
            .filter((p) => p.id !== defaults.id)
            .map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.label}
              </NativeSelectOption>
            ))}
        </NativeSelect>
        <FieldDescription>Teams nest up to 4 levels, e.g. Engineering → Platform → API.</FieldDescription>
        {state.fieldErrors?.parentTeamId ? <FieldError>{state.fieldErrors.parentTeamId}</FieldError> : null}
      </Field>
    </FieldGroup>
  );
}

export function CreateTeamDialog({ slug, parents, defaultParentId }: { slug: string; parents: ParentOption[]; defaultParentId?: string }) {
  const [state, action] = useActionState<ActionResult, FormData>(createTeamAction, {});
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={defaultParentId ? "outline" : "default"}>
          <PlusIcon data-icon="inline-start" />
          {defaultParentId ? "Add sub-team" : "New team"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={action} noValidate className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>{defaultParentId ? "New sub-team" : "New team"}</DialogTitle>
            <DialogDescription>You&apos;ll be the team&apos;s lead. You can hand that over later.</DialogDescription>
          </DialogHeader>
          <WorkspaceField slug={slug} />
          <FormError error={state.error} />
          <TeamFields state={state} parents={parents} defaults={{ name: "", description: null, visibility: "open", parentTeamId: defaultParentId ?? null }} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <PendingButton pendingLabel="Creating…">Create team</PendingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditTeamForm({ slug, team, parents }: { slug: string; team: TeamFormDefaults & { id: string }; parents: ParentOption[] }) {
  const [state, action] = useActionState<ActionResult, FormData>(updateTeamAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="teamId" value={team.id} />
      <FormError error={state.error} />
      <TeamFields state={state} parents={parents} defaults={team} />
      <PendingButton className="self-start" pendingLabel="Saving…">
        Save team
      </PendingButton>
    </form>
  );
}
