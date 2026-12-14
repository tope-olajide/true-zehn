"use client";

import { CheckCircle2Icon, CircleAlertIcon } from "lucide-react";
import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldGroup } from "@/components/ui/field";
import { signInAction, type FormState } from "@/server/auth/actions";
import { PasswordField, TextField } from "./form-fields";
import { SubmitButton } from "./submit-button";

export function SignInForm({ next, notice, defaultIdentifier }: { next?: string; notice?: string; defaultIdentifier?: string }) {
  const [state, action] = useActionState<FormState, FormData>(signInAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      {notice && !state.error ? (
        <Alert role="status">
          <CheckCircle2Icon />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <CircleAlertIcon />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <input type="hidden" name="next" value={next ?? ""} />
      <FieldGroup>
        <TextField
          name="identifier"
          label="Username or email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
          defaultValue={state.values?.identifier ?? defaultIdentifier}
          error={state.fieldErrors?.identifier}
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="current-password"
          error={state.fieldErrors?.password}
          description="Forgot it? Ask the owner of this TrueZehn instance for a one-time reset link."
        />
      </FieldGroup>
      <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
    </form>
  );
}
