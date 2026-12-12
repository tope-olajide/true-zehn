"use client";

import { useActionState, useId } from "react";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, useResultToast, WorkspaceField } from "@/components/shared/form-bits";
import { TimeZoneSelect } from "@/components/shared/time-zone-select";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { WEEKDAYS } from "@/lib/time";
import type { ActionResult } from "@/server/errors";
import { saveProfileAction } from "@/server/members/actions";
import { LOCALES } from "@/server/members/schema";
import { onboardingProfileAction } from "@/server/onboarding/actions";

export type ProfileDefaults = {
  title: string | null;
  bio: string | null;
  timezone: string | null;
  locale: string | null;
  workingHours: { start: string; end: string; days: number[] } | null;
  managerMemberId: string | null;
};

/** Working days and hours, rendered as native-submitting checkboxes and time inputs. */
function WorkingHoursFields({ defaults, values, errors }: { defaults: ProfileDefaults; values?: Record<string, string>; errors?: Record<string, string> }) {
  const startId = useId();
  const endId = useId();
  const days = values?.days !== undefined ? values.days.split(",").filter(Boolean).map(Number) : (defaults.workingHours?.days ?? [1, 2, 3, 4, 5]);
  return (
    <FieldSet>
      <FieldLegend variant="label">Working hours</FieldLegend>
      <FieldDescription>Reminders and teammates&apos; &quot;local time&quot; hints respect these.</FieldDescription>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={errors?.hoursStart ? true : undefined}>
          <FieldLabel htmlFor={startId}>Start</FieldLabel>
          <input
            id={startId}
            name="hoursStart"
            type="time"
            defaultValue={values?.hoursStart ?? defaults.workingHours?.start ?? "09:00"}
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          />
          {errors?.hoursStart ? <FieldError>{errors.hoursStart}</FieldError> : null}
        </Field>
        <Field data-invalid={errors?.hoursEnd ? true : undefined}>
          <FieldLabel htmlFor={endId}>End</FieldLabel>
          <input
            id={endId}
            name="hoursEnd"
            type="time"
            defaultValue={values?.hoursEnd ?? defaults.workingHours?.end ?? "17:00"}
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          />
          {errors?.hoursEnd ? <FieldError>{errors.hoursEnd}</FieldError> : null}
        </Field>
      </div>
      <Field data-invalid={errors?.days ? true : undefined}>
        <span className="text-sm font-medium" aria-hidden>
          Days
        </span>
        <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Working days">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <Checkbox name="days" value={String(i)} defaultChecked={days.includes(i)} />
              {d.slice(0, 3)}
            </label>
          ))}
        </div>
        {errors?.days ? <FieldError>{errors.days}</FieldError> : null}
      </Field>
    </FieldSet>
  );
}

export function OnboardingProfileForm({ slug, defaults, workspaceZone }: { slug: string; defaults: ProfileDefaults; workspaceZone: string }) {
  const [state, action] = useActionState<ActionResult, FormData>(onboardingProfileAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      <FormError error={state.error} />
      <FieldGroup>
        <TextField name="title" label="Title (optional)" placeholder="e.g. Product designer" defaultValue={state.values?.title ?? defaults.title ?? ""} error={state.fieldErrors?.title} />
        <TimeZoneSelect value={state.values?.timezone ?? defaults.timezone ?? undefined} error={state.fieldErrors?.timezone} description={`The workspace uses ${workspaceZone}.`} />
        <WorkingHoursFields defaults={defaults} values={state.values} errors={state.fieldErrors} />
      </FieldGroup>
      <PendingButton className="self-start" pendingLabel="Saving…">
        Save and continue
      </PendingButton>
    </form>
  );
}

export function ProfileForm({
  slug,
  defaults,
  workspaceZone,
  people,
}: {
  slug: string;
  defaults: ProfileDefaults;
  workspaceZone: string;
  people: { memberId: string; name: string; username: string | null }[];
}) {
  const [state, action] = useActionState<ActionResult, FormData>(saveProfileAction, {});
  useResultToast(state, "Profile saved");
  const v = state.values;
  const bioId = useId();
  const localeId = useId();
  const managerId = useId();
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      <FormError error={state.error} />
      <FieldGroup>
        <TextField name="title" label="Title" placeholder="e.g. Product designer" defaultValue={v?.title ?? defaults.title ?? ""} error={state.fieldErrors?.title} />
        <Field data-invalid={state.fieldErrors?.bio ? true : undefined}>
          <FieldLabel htmlFor={bioId}>Bio</FieldLabel>
          <Textarea id={bioId} name="bio" rows={3} maxLength={500} defaultValue={v?.bio ?? defaults.bio ?? ""} placeholder="What you work on, what people can ask you about." />
          <FieldDescription>Shown on your profile to people in this workspace. Up to 500 characters.</FieldDescription>
          {state.fieldErrors?.bio ? <FieldError>{state.fieldErrors.bio}</FieldError> : null}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <TimeZoneSelect
            value={v?.timezone ?? defaults.timezone ?? ""}
            allowInherit={`Workspace zone (${workspaceZone.replaceAll("_", " ")})`}
            error={state.fieldErrors?.timezone}
          />
          <Field>
            <FieldLabel htmlFor={localeId}>Language and region</FieldLabel>
            <NativeSelect id={localeId} name="locale" defaultValue={v?.locale ?? defaults.locale ?? ""}>
              {Object.entries(LOCALES).map(([k, label]) => (
                <NativeSelectOption key={k} value={k}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>Formats numbers and times for you.</FieldDescription>
          </Field>
        </div>
        <WorkingHoursFields defaults={defaults} values={v} errors={state.fieldErrors} />
        <Field data-invalid={state.fieldErrors?.managerMemberId ? true : undefined}>
          <FieldLabel htmlFor={managerId}>Manager</FieldLabel>
          <NativeSelect id={managerId} name="managerMemberId" defaultValue={v?.managerMemberId ?? defaults.managerMemberId ?? ""}>
            <NativeSelectOption value="">No manager set</NativeSelectOption>
            {people.map((p) => (
              <NativeSelectOption key={p.memberId} value={p.memberId}>
                {p.name}
                {p.username ? ` (@${p.username})` : ""}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>Draws the manager line on the org map. Optional.</FieldDescription>
          {state.fieldErrors?.managerMemberId ? <FieldError>{state.fieldErrors.managerMemberId}</FieldError> : null}
        </Field>
      </FieldGroup>
      <PendingButton className="self-start" pendingLabel="Saving…">
        Save profile
      </PendingButton>
    </form>
  );
}
