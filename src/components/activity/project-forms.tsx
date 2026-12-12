"use client";

import { PlusIcon } from "lucide-react";
import { useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { createProjectAction, updateProjectAction } from "@/server/activity/feed-actions";
import type { ActionResult } from "@/server/errors";

export function NewProjectDialog({ slug, teams }: { slug: string; teams: { id: string; name: string }[] }) {
  const [state, action] = useActionState<ActionResult, FormData>(createProjectAction, {});
  const [open, setOpen] = useState(false);
  const descId = useId();
  const teamId = useId();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <PlusIcon data-icon="inline-start" />
          New project
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={action} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>Projects group related work across people and sources.</DialogDescription>
          </DialogHeader>
          <WorkspaceField slug={slug} />
          <FormError error={state.error} />
          <FieldGroup>
            <TextField name="name" label="Project name" required maxLength={60} defaultValue={state.values?.name} error={state.fieldErrors?.name} />
            <Field data-invalid={state.fieldErrors?.description ? true : undefined}>
              <FieldLabel htmlFor={descId}>What it&apos;s for (optional)</FieldLabel>
              <Textarea id={descId} name="description" rows={2} maxLength={280} defaultValue={state.values?.description} />
              {state.fieldErrors?.description ? <FieldError>{state.fieldErrors.description}</FieldError> : null}
            </Field>
            <Field data-invalid={state.fieldErrors?.teamId ? true : undefined}>
              <FieldLabel htmlFor={teamId}>Team (optional)</FieldLabel>
              <NativeSelect id={teamId} name="teamId" defaultValue={state.values?.teamId ?? ""}>
                <NativeSelectOption value="">No team</NativeSelectOption>
                {teams.map((t) => (
                  <NativeSelectOption key={t.id} value={t.id}>
                    {t.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {state.fieldErrors?.teamId ? <FieldError>{state.fieldErrors.teamId}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <PendingButton pendingLabel="Creating…">Create project</PendingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditProjectForm({ slug, project }: { slug: string; project: { id: string; name: string; description: string | null; status: "active" | "archived" } }) {
  const [state, action] = useActionState<ActionResult, FormData>(updateProjectAction, {});
  const descId = useId();
  const statusId = useId();
  useEffect(() => {
    if (state.ok) toast.success("Project saved");
  }, [state]);
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="projectId" value={project.id} />
      <FormError error={state.error} />
      <TextField name="name" label="Name" defaultValue={project.name} maxLength={60} error={state.fieldErrors?.name} />
      <Field>
        <FieldLabel htmlFor={descId}>Description</FieldLabel>
        <Textarea id={descId} name="description" rows={2} maxLength={280} defaultValue={project.description ?? ""} />
      </Field>
      <Field>
        <FieldLabel htmlFor={statusId}>Status</FieldLabel>
        <NativeSelect id={statusId} name="status" defaultValue={project.status}>
          <NativeSelectOption value="active">Active</NativeSelectOption>
          <NativeSelectOption value="archived">Archived (hidden from pickers)</NativeSelectOption>
        </NativeSelect>
      </Field>
      <PendingButton variant="outline" size="sm" className="self-start" pendingLabel="Saving…">
        Save project
      </PendingButton>
    </form>
  );
}
