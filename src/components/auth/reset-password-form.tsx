"use client";

import { useActionState } from "react";
import { FormError } from "@/components/shared/form-bits";
import { FieldGroup } from "@/components/ui/field";
import { resetPasswordAction, type FormState } from "@/server/auth/actions";
import { PasswordField } from "./form-fields";
import { SubmitButton } from "./submit-button";

export function ResetPasswordForm({ token, username }: { token: string; username: string | null }) {
  const [state, action] = useActionState<FormState, FormData>(resetPasswordAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <input type="hidden" name="token" value={token} />
      {/* Lets password managers save the new password against the right account. */}
      <input type="hidden" name="username" autoComplete="username" value={username ?? ""} />
      <FormError error={state.error} />
      {username ? (
        <p className="text-sm text-muted-foreground">
          For <strong className="text-foreground">@{username}</strong>
        </p>
      ) : null}
      <FieldGroup>
        <PasswordField name="password" label="New password" autoComplete="new-password" error={state.fieldErrors?.password} description="At least 10 characters." />
      </FieldGroup>
      <SubmitButton pendingLabel="Saving…">Save new password</SubmitButton>
    </form>
  );
}
