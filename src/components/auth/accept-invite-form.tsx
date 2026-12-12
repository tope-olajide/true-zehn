"use client";

import { useActionState } from "react";
import { FormError } from "@/components/shared/form-bits";
import type { ActionResult } from "@/server/errors";
import { acceptInviteAction } from "@/server/invites/actions";
import { SubmitButton } from "./submit-button";

export function AcceptInviteForm({ token, name, username }: { token: string; name: string; username: string | null }) {
  const [state, action] = useActionState<ActionResult, FormData>(acceptInviteAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormError error={state.error} />
      <p className="text-sm text-muted-foreground">
        Joining as <strong className="text-foreground">{name}</strong>
        {username ? ` (@${username})` : ""}.
      </p>
      <SubmitButton pendingLabel="Joining…">Join workspace</SubmitButton>
    </form>
  );
}
