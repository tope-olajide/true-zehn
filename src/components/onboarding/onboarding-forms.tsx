"use client";

import { LockIcon, UsersIcon } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { ActionResult } from "@/server/errors";
import { JOB_ROLES } from "@/server/members/schema";
import { onboardingRoleAction, onboardingTeamAction } from "@/server/onboarding/actions";

export function TeamStepForm({
  slug,
  canCreate,
  openTeams,
}: {
  slug: string;
  canCreate: boolean;
  openTeams: { id: string; name: string; memberCount: number }[];
}) {
  const [state, action] = useActionState<ActionResult, FormData>(onboardingTeamAction, {});
  const [mode, setMode] = useState<"create" | "join">(canCreate ? "create" : "join");
  const joinId = useId();
  const visId = useId();
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      <FormError error={state.error} />
      {canCreate && openTeams.length > 0 ? (
        <FieldSet>
          <FieldLegend variant="label">What would you like to do?</FieldLegend>
          <RadioGroup name="mode" value={mode} onValueChange={(v) => setMode(v as "create" | "join")} className="grid gap-3 sm:grid-cols-2">
            <FieldLabel htmlFor={`${joinId}-create`}>
              <Field orientation="horizontal">
                <RadioGroupItem value="create" id={`${joinId}-create`} />
                <FieldContent>
                  <FieldTitle>Create a team</FieldTitle>
                  <FieldDescription>You&apos;ll be its lead.</FieldDescription>
                </FieldContent>
              </Field>
            </FieldLabel>
            <FieldLabel htmlFor={`${joinId}-join`}>
              <Field orientation="horizontal">
                <RadioGroupItem value="join" id={`${joinId}-join`} />
                <FieldContent>
                  <FieldTitle>Join a team</FieldTitle>
                  <FieldDescription>Pick one of the open teams.</FieldDescription>
                </FieldContent>
              </Field>
            </FieldLabel>
          </RadioGroup>
        </FieldSet>
      ) : (
        <input type="hidden" name="mode" value={mode} />
      )}
      {mode === "create" ? (
        <FieldGroup>
          <TextField name="name" label="Team name" placeholder="e.g. Platform" required defaultValue={state.values?.name} error={state.fieldErrors?.name} />
          <Field>
            <FieldLabel htmlFor={visId}>Who can see it</FieldLabel>
            <NativeSelect id={visId} name="visibility" defaultValue={state.values?.visibility ?? "open"}>
              <NativeSelectOption value="open">Open: everyone in the workspace can see and join</NativeSelectOption>
              <NativeSelectOption value="private">Private: only members and admins can see it</NativeSelectOption>
            </NativeSelect>
          </Field>
        </FieldGroup>
      ) : (
        <Field data-invalid={state.fieldErrors?.teamId ? true : undefined}>
          <FieldLabel htmlFor={joinId}>Team</FieldLabel>
          <NativeSelect id={joinId} name="teamId" defaultValue={state.values?.teamId ?? ""}>
            <NativeSelectOption value="">Choose a team</NativeSelectOption>
            {openTeams.map((t) => (
              <NativeSelectOption key={t.id} value={t.id}>
                {t.name} ({t.memberCount} {t.memberCount === 1 ? "person" : "people"})
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {state.fieldErrors?.teamId ? <FieldError>{state.fieldErrors.teamId}</FieldError> : null}
        </Field>
      )}
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        {mode === "create" ? <UsersIcon className="size-4" aria-hidden /> : <LockIcon className="size-4" aria-hidden />}
        {mode === "create"
          ? "Nest teams and add people later from Teams & People."
          : "Private teams don't appear here. Their lead adds you."}
      </p>
      <PendingButton className="self-start" pendingLabel="Saving…">
        {mode === "create" ? "Create team and continue" : "Join and continue"}
      </PendingButton>
    </form>
  );
}

export function RoleStepForm({ slug, current }: { slug: string; current: string | null }) {
  const [state, action] = useActionState<ActionResult, FormData>(onboardingRoleAction, {});
  const id = useId();
  const error = state.fieldErrors?.jobRole;
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      <FormError error={state.error} />
      <FieldSet data-invalid={error ? true : undefined}>
        <FieldLegend variant="label">Which describes your work best?</FieldLegend>
        <FieldDescription>This only tailors defaults, like which sources and questions we suggest. It doesn&apos;t change your permissions.</FieldDescription>
        <RadioGroup name="jobRole" defaultValue={state.values?.jobRole ?? current ?? undefined} className="grid gap-3 sm:grid-cols-2">
          {Object.entries(JOB_ROLES).map(([value, label]) => (
            <FieldLabel key={value} htmlFor={`${id}-${value}`}>
              <Field orientation="horizontal">
                <RadioGroupItem value={value} id={`${id}-${value}`} aria-invalid={error ? true : undefined} />
                <FieldContent>
                  <FieldTitle>{label}</FieldTitle>
                </FieldContent>
              </Field>
            </FieldLabel>
          ))}
        </RadioGroup>
        {error ? <FieldError>{error}</FieldError> : null}
      </FieldSet>
      <PendingButton className="self-start" pendingLabel="Saving…">
        Save and continue
      </PendingButton>
    </form>
  );
}
