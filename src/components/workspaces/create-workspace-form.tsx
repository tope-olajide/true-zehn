"use client";

import { useActionState } from "react";
import { TextField } from "@/components/auth/form-fields";
import { SubmitButton } from "@/components/auth/submit-button";
import { FormError } from "@/components/shared/form-bits";
import { TimeZoneSelect } from "@/components/shared/time-zone-select";
import { FieldGroup } from "@/components/ui/field";
import type { FormState } from "@/server/auth/actions";
import { createWorkspaceAction } from "@/server/workspaces/actions";

export function CreateWorkspaceForm() {
  const [state, action] = useActionState<FormState, FormData>(createWorkspaceAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <FormError error={state.error} />
      <FieldGroup>
        <TextField
          name="name"
          label="Workspace name"
          placeholder="e.g. Northstar Studio"
          required
          autoFocus
          defaultValue={state.values?.name}
          error={state.fieldErrors?.name}
          description="Usually your team or company name. You can change it later."
        />
        <TimeZoneSelect
          value={state.values?.timezone}
          error={state.fieldErrors?.timezone}
          description="Morning Briefs and reminders follow this zone unless a person sets their own."
        />
      </FieldGroup>
      <SubmitButton pendingLabel="Creating workspace…">Create workspace</SubmitButton>
    </form>
  );
}
