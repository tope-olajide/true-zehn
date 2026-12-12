"use client";

import { CircleAlertIcon } from "lucide-react";
import { useActionState, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldGroup } from "@/components/ui/field";
import { registerAction, type FormState } from "@/server/auth/actions";
import { normalizeUsername, PASSWORD_MIN, usernameProblem } from "@/server/auth/rules";
import { PasswordField, TextField } from "./form-fields";
import { SubmitButton } from "./submit-button";

export function RegisterForm({ next }: { next?: string }) {
  const [state, action] = useActionState<FormState, FormData>(registerAction, {});
  const [usernameHint, setUsernameHint] = useState<string | null>(null);

  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <CircleAlertIcon />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <input type="hidden" name="next" value={next ?? ""} />
      {/* Honeypot: hidden from people and assistive tech; bots tend to fill it. */}
      <div aria-hidden className="absolute -left-[10000px] size-px overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <FieldGroup>
        <TextField
          name="username"
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
          defaultValue={state.values?.username}
          description="3 to 30 characters: lowercase letters, numbers, dots, and underscores. You sign in with it."
          error={state.fieldErrors?.username ?? usernameHint ?? undefined}
          onBlur={(e) => setUsernameHint(e.currentTarget.value ? usernameProblem(normalizeUsername(e.currentTarget.value)) : null)}
        />
        <TextField
          name="name"
          label="Your name"
          autoComplete="name"
          required
          defaultValue={state.values?.name}
          error={state.fieldErrors?.name}
        />
        <TextField
          name="email"
          label="Email (optional)"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.email}
          description="Not required. Add one later to receive email notifications once your workspace sets up email."
          error={state.fieldErrors?.email}
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="new-password"
          description={`At least ${PASSWORD_MIN} characters. A short phrase is easier to remember than symbols.`}
          error={state.fieldErrors?.password}
        />
      </FieldGroup>
      <SubmitButton pendingLabel="Creating your account…">Create account</SubmitButton>
    </form>
  );
}
