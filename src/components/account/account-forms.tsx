"use client";

import { CircleAlertIcon } from "lucide-react";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { PasswordField, TextField } from "@/components/auth/form-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useFormStatus } from "react-dom";
import { Spinner } from "@/components/ui/spinner";
import { changePasswordAction, updateProfileAction, type FormState } from "@/server/auth/actions";
import { PASSWORD_MIN } from "@/server/auth/rules";

function Save({ label, pending }: { label: string; pending: string }) {
  const { pending: isPending } = useFormStatus();
  return (
    <Button type="submit" disabled={isPending} className="self-start">
      {isPending ? <Spinner data-icon="inline-start" /> : null}
      {isPending ? pending : label}
    </Button>
  );
}

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action] = useActionState<FormState, FormData>(updateProfileAction, {});
  useEffect(() => {
    if (state.values && !state.error && !Object.keys(state.fieldErrors ?? {}).length) toast.success("Profile saved");
  }, [state]);
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <CircleAlertIcon />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup>
        <TextField name="name" label="Name" autoComplete="name" required defaultValue={state.values?.name ?? name} error={state.fieldErrors?.name} />
        <TextField
          name="email"
          label="Email (optional)"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.email ?? email}
          description="Used only for email notifications, once your workspace turns email on. Never required to sign in."
          error={state.fieldErrors?.email}
        />
      </FieldGroup>
      <Save label="Save profile" pending="Saving…" />
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(changePasswordAction, {});
  useEffect(() => {
    if (state.values?.done) toast.success("Password changed. Other devices were signed out.");
  }, [state]);
  return (
    <form action={action} noValidate className="flex flex-col gap-6" key={state.values?.done ? "done" : "form"}>
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <CircleAlertIcon />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup>
        <PasswordField name="currentPassword" label="Current password" autoComplete="current-password" error={state.fieldErrors?.currentPassword} />
        <PasswordField
          name="newPassword"
          label="New password"
          autoComplete="new-password"
          description={`At least ${PASSWORD_MIN} characters. Changing it signs out your other devices.`}
          error={state.fieldErrors?.newPassword}
        />
      </FieldGroup>
      <Save label="Change password" pending="Changing…" />
    </form>
  );
}
