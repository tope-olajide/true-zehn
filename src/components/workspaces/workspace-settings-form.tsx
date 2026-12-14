"use client";

import { useActionState, useId } from "react";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, useResultToast, WorkspaceField } from "@/components/shared/form-bits";
import { TimeZoneSelect } from "@/components/shared/time-zone-select";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { WEEKDAYS } from "@/lib/time";
import type { ActionResult } from "@/server/errors";
import { saveWorkspaceSettingsAction } from "@/server/workspaces/actions";

const DATE_FORMATS = { medium: "Dec 11, 2026", iso: "2026-12-11", dmy: "11/12/2026", mdy: "12/11/2026" };

export type WorkspaceSettingsDefaults = { name: string; timezone: string; weekStart: number; dateFormat: string };

export function WorkspaceSettingsForm({
  slug,
  defaults,
  onboarding,
}: {
  slug: string;
  defaults: WorkspaceSettingsDefaults;
  onboarding?: boolean;
}) {
  const [state, action] = useActionState<ActionResult, FormData>(saveWorkspaceSettingsAction, {});
  useResultToast(state, "Workspace settings saved");
  const v = state.values;
  const weekId = useId();
  const fmtId = useId();
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      {onboarding ? <input type="hidden" name="next" value="onboarding" /> : null}
      <FormError error={state.error} />
      <FieldGroup>
        <TextField
          name="name"
          label="Workspace name"
          required
          defaultValue={v?.name ?? defaults.name}
          error={state.fieldErrors?.name}
          description={`The address stays /w/${slug} if you rename it.`}
        />
        <TimeZoneSelect value={v?.timezone ?? defaults.timezone} error={state.fieldErrors?.timezone} description="The default for schedules and dates. People can set their own." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={weekId}>Week starts on</FieldLabel>
            <NativeSelect id={weekId} name="weekStart" defaultValue={v?.weekStart ?? String(defaults.weekStart)}>
              {WEEKDAYS.map((d, i) => (
                <NativeSelectOption key={d} value={String(i)}>
                  {d}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>Used by weekly views and recaps.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={fmtId}>Date format</FieldLabel>
            <NativeSelect id={fmtId} name="dateFormat" defaultValue={v?.dateFormat ?? defaults.dateFormat}>
              {Object.entries(DATE_FORMATS).map(([k, example]) => (
                <NativeSelectOption key={k} value={k}>
                  {example}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>How dates appear across the workspace.</FieldDescription>
          </Field>
        </div>
      </FieldGroup>
      <PendingButton className="self-start" pendingLabel="Saving…">
        {onboarding ? "Save and continue" : "Save changes"}
      </PendingButton>
    </form>
  );
}
