"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { ActionResult } from "@/server/errors";

export function FormError({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" role="alert">
      <CircleAlertIcon />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

/** Submit button showing progress for its own form. */
export function PendingButton({
  children,
  pendingLabel,
  ...props
}: { children: ReactNode; pendingLabel?: string } & Omit<ComponentProps<typeof Button>, "type">) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} aria-disabled={pending || undefined} {...props}>
      {pending ? <Spinner data-icon="inline-start" /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}

/** Toasts once per new successful result (and per new error when `errors` is set). */
export function useResultToast(state: ActionResult, success: string, { errors = false } = {}) {
  const last = useRef<ActionResult | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) toast.success(success);
    else if (errors && state.error) toast.error(state.error);
  }, [state, success, errors]);
}

/** Hidden field carrying the workspace slug; the server resolves membership from the session. */
export function WorkspaceField({ slug }: { slug: string }) {
  return <input type="hidden" name="workspace" value={slug} />;
}
