"use client";

import { CircleAlertIcon } from "lucide-react";
import { useActionState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import { claimInstanceAction, type FormState } from "@/server/auth/actions";
import { PASSWORD_MIN } from "@/server/auth/rules";
import { PasswordField, TextField } from "./form-fields";
import { SubmitButton } from "./submit-button";

export function SetupForm() {
  const [state, action] = useActionState<FormState, FormData>(claimInstanceAction, {});
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <CircleAlertIcon />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <input type="hidden" name="website" value="" />
      <FieldGroup>
        <PasswordField
          name="token"
          label="Setup token"
          autoComplete="current-password"
          description="The INSTANCE_SETUP_TOKEN value you added in Netlify. It works once."
          error={state.fieldErrors?.token}
        />
        <FieldSeparator>Owner account</FieldSeparator>
        <TextField
          name="username"
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={state.values?.username}
          error={state.fieldErrors?.username}
        />
        <TextField name="name" label="Your name" autoComplete="name" required defaultValue={state.values?.name} error={state.fieldErrors?.name} />
        <TextField
          name="email"
          label="Email (optional)"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.email}
          error={state.fieldErrors?.email}
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="new-password"
          description={`At least ${PASSWORD_MIN} characters.`}
          error={state.fieldErrors?.password}
        />
      </FieldGroup>
      <SubmitButton pendingLabel="Claiming…">Claim this instance</SubmitButton>
    </form>
  );
}
