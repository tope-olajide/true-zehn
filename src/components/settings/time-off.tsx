"use client";

import { Trash2Icon } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { holidayAction, leaveAction } from "@/server/checkins/actions";
import type { ActionResult } from "@/server/errors";

function useAdd(action: (s: ActionResult, f: FormData) => Promise<ActionResult>, ok: string) {
  const [state, run] = useActionState<ActionResult, FormData>(action, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) {
      toast.success(ok);
      form.current?.reset();
    }
  }, [state, ok]);
  return { state, run, form };
}

function RemoveButton({ slug, id, label, action }: { slug: string; id: string; label: string; action: (s: ActionResult, f: FormData) => Promise<ActionResult> }) {
  const [state, run] = useActionState<ActionResult, FormData>(action, {});
  useEffect(() => {
    if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={run}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value="remove" />
      <input type="hidden" name="id" value={id} />
      <PendingButton variant="ghost" size="icon-xs" aria-label={label}>
        <Trash2Icon />
      </PendingButton>
    </form>
  );
}

export function HolidaysForm({ slug, holidays }: { slug: string; holidays: { id: string; holidayDate: string; name: string; label: string }[] }) {
  const { state, run, form } = useAdd(holidayAction, "Holiday added");
  return (
    <div className="flex flex-col gap-3">
      {holidays.length ? (
        <ul className="flex flex-col gap-1">
          {holidays.map((h) => (
            <li key={h.id} className="flex items-center gap-2 text-sm">
              <span className="w-32">{h.label}</span>
              <span className="flex-1">{h.name}</span>
              <RemoveButton slug={slug} id={h.id} label={`Remove ${h.name}`} action={holidayAction} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No holidays yet. Check-ins and reminders skip these days for everyone.</p>
      )}
      <form ref={form} action={run} noValidate className="grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
        <WorkspaceField slug={slug} />
        <TextField name="date" label="Date" type="date" error={state.fieldErrors?.date} />
        <TextField name="name" label="Name" placeholder="e.g. Christmas Day" maxLength={60} error={state.fieldErrors?.name} />
        <PendingButton variant="outline">Add holiday</PendingButton>
      </form>
      <FormError error={state.error} />
    </div>
  );
}

export function LeaveForm({ slug, leave }: { slug: string; leave: { id: string; label: string; note: string | null }[] }) {
  const { state, run, form } = useAdd(leaveAction, "Time off added");
  return (
    <div className="flex flex-col gap-3">
      {leave.length ? (
        <ul className="flex flex-col gap-1">
          {leave.map((l) => (
            <li key={l.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">
                {l.label}
                {l.note ? <span className="text-muted-foreground"> · {l.note}</span> : null}
              </span>
              <RemoveButton slug={slug} id={l.id} label={`Remove time off ${l.label}`} action={leaveAction} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No time off planned. While you&apos;re away you won&apos;t be expected to check in.</p>
      )}
      <form ref={form} action={run} noValidate className="grid gap-3 sm:grid-cols-[10rem_10rem_1fr_auto] sm:items-end">
        <WorkspaceField slug={slug} />
        <TextField name="startsOn" label="From" type="date" error={state.fieldErrors?.startsOn} />
        <TextField name="endsOn" label="To" type="date" error={state.fieldErrors?.endsOn} />
        <TextField name="note" label="Note (optional)" maxLength={120} placeholder="e.g. Holiday in Accra" />
        <PendingButton variant="outline">Add time off</PendingButton>
      </form>
      <FormError error={state.error} />
    </div>
  );
}
