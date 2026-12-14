"use client";

import { useId, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { timeZones } from "@/lib/time";

const subscribe = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * Time zone picker. With no saved value it defaults to the browser's zone after hydration (the
 * server renders UTC). `allowInherit` adds an empty "use the workspace zone" option.
 */
export function TimeZoneSelect({
  name = "timezone",
  label = "Time zone",
  value,
  error,
  description,
  allowInherit,
}: {
  name?: string;
  label?: string;
  value?: string | null;
  error?: string;
  description?: ReactNode;
  allowInherit?: string;
}) {
  const id = useId();
  const detected = useSyncExternalStore(subscribe, browserZone, () => "UTC");
  const all = timeZones();
  const fallback = allowInherit ? "" : all.includes(detected) ? detected : "UTC";
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} name={name} key={value ? "saved" : detected} defaultValue={value ?? fallback} aria-invalid={error ? true : undefined}>
        {allowInherit ? <NativeSelectOption value="">{allowInherit}</NativeSelectOption> : null}
        {all.map((z) => (
          <NativeSelectOption key={z} value={z}>
            {z.replaceAll("_", " ")}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}
