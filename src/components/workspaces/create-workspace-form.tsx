"use client";

import { CircleAlertIcon } from "lucide-react";
import { useActionState, useId, useSyncExternalStore } from "react";
import { TextField } from "@/components/auth/form-fields";
import { SubmitButton } from "@/components/auth/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { FormState } from "@/server/auth/actions";
import { createWorkspaceAction } from "@/server/workspaces/actions";

const subscribe = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function zones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

export function CreateWorkspaceForm() {
  const [state, action] = useActionState<FormState, FormData>(createWorkspaceAction, {});
  // The browser's time zone is the sensible default; the server render uses UTC until hydrated.
  const detected = useSyncExternalStore(subscribe, browserZone, () => "UTC");
  const tzId = useId();
  const tzError = state.fieldErrors?.timezone;
  const all = zones();

  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <CircleAlertIcon />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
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
        <Field data-invalid={tzError ? true : undefined}>
          <FieldLabel htmlFor={tzId}>Time zone</FieldLabel>
          <NativeSelect
            id={tzId}
            name="timezone"
            key={detected}
            defaultValue={state.values?.timezone ?? (all.includes(detected) ? detected : "UTC")}
            aria-invalid={tzError ? true : undefined}
          >
            {all.map((z) => (
              <NativeSelectOption key={z} value={z}>
                {z.replaceAll("_", " ")}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>Morning Briefs and reminders follow this zone unless a person sets their own.</FieldDescription>
          {tzError ? <FieldError>{tzError}</FieldError> : null}
        </Field>
      </FieldGroup>
      <SubmitButton pendingLabel="Creating workspace…">Create workspace</SubmitButton>
    </form>
  );
}
