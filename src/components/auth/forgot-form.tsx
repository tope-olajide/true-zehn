"use client";

import { CheckCircle2Icon } from "lucide-react";
import { useActionState } from "react";
import { TextField } from "@/components/auth/form-fields";
import { PendingButton } from "@/components/shared/form-bits";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { forgotPasswordAction, type R } from "@/server/channels/actions";

export function ForgotForm() {
  const [state, action] = useActionState<R, FormData>(forgotPasswordAction, {});
  if (state.ok)
    return (
      <Alert role="status">
        <CheckCircle2Icon />
        <AlertDescription>{state.message}</AlertDescription>
      </Alert>
    );
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <TextField name="username" label="Username" autoComplete="username" autoCapitalize="none" spellCheck={false} error={state.fieldErrors?.username} />
      <PendingButton pendingLabel="Sending…">Send reset link</PendingButton>
    </form>
  );
}
