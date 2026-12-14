"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useId, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";

type BaseProps = {
  name: string;
  label: string;
  description?: ReactNode;
  error?: string;
  defaultValue?: string;
};

/** Labelled text field with validation state wired for screen readers (data-invalid + aria-invalid). */
export function TextField({
  name,
  label,
  description,
  error,
  defaultValue,
  ...inputProps
}: BaseProps & Omit<ComponentProps<typeof Input>, "name" | "defaultValue">) {
  const id = useId();
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        name={name}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={[description ? descId : "", error ? errId : ""].filter(Boolean).join(" ") || undefined}
        {...inputProps}
      />
      {description ? <FieldDescription id={descId}>{description}</FieldDescription> : null}
      {error ? <FieldError id={errId}>{error}</FieldError> : null}
    </Field>
  );
}

/** Password field with a show/hide toggle. */
export function PasswordField({
  name,
  label,
  description,
  error,
  autoComplete,
}: BaseProps & { autoComplete: "current-password" | "new-password" }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup>
        <InputGroupInput
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={[description ? descId : "", error ? errId : ""].filter(Boolean).join(" ") || undefined}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {description ? <FieldDescription id={descId}>{description}</FieldDescription> : null}
      {error ? <FieldError id={errId}>{error}</FieldError> : null}
    </Field>
  );
}
