"use client";

import { BedIcon, ClockIcon, LockIcon, PencilIcon, UndoIcon } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dayStatusAction } from "@/server/checkins/actions";
import type { ActionResult } from "@/server/errors";
import { CheckinForm, type CheckinDefaults } from "./checkin-form";

type FormProps = Omit<React.ComponentProps<typeof CheckinForm>, "editing" | "onDone">;

function StatusButton({ slug, op, label, icon, variant = "outline" }: { slug: string; op: string; label: string; icon: React.ReactNode; variant?: "outline" | "ghost" }) {
  const [state, action] = useActionState<ActionResult, FormData>(dayStatusAction, {});
  useEffect(() => {
    if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value={op} />
      <PendingButton variant={variant} size="sm">
        {icon}
        {label}
      </PendingButton>
    </form>
  );
}

/** The author's check-in for today: form, or the submitted check-in with Edit; plus not working and snooze. */
export function CheckinPanel({
  form,
  submitted,
  status,
  privateFields,
}: {
  form: FormProps;
  submitted: CheckinDefaults | null;
  status: "submitted" | "not_working" | "snoozed" | null;
  privateFields: { reflection: string | null; energy: number | null };
}) {
  const [editing, setEditing] = useState(false);
  if (status === "not_working") {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2">
          <BedIcon className="size-4 text-muted-foreground" aria-hidden /> You marked today as not working. No reminders today.
        </p>
        <StatusButton slug={form.slug} op="clear" label="I'm working after all" icon={<UndoIcon data-icon="inline-start" />} />
      </div>
    );
  }
  if (submitted && !editing) {
    const b = submitted;
    return (
      <div className="flex flex-col gap-4">
        <dl className="flex flex-col gap-3 text-sm">
          {b.progress ? (
            <div>
              <dt className="font-medium">Done</dt>
              <dd className="whitespace-pre-line text-muted-foreground">{b.progress}</dd>
            </div>
          ) : null}
          {b.plan ? (
            <div>
              <dt className="font-medium">Plan</dt>
              <dd className="whitespace-pre-line text-muted-foreground">{b.plan}</dd>
            </div>
          ) : null}
          {b.blockers.length ? (
            <div>
              <dt className="font-medium">Blockers</dt>
              <dd>
                <ul className="list-disc pl-5 text-muted-foreground">
                  {b.blockers.map((x, i) => (
                    <li key={i}>
                      {x.text}
                      {x.waitingOnMemberId ? ` (waiting on ${form.people.find((m) => m.memberId === x.waitingOnMemberId)?.name ?? "a teammate"})` : ""}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ) : null}
          {b.learning ? (
            <div>
              <dt className="font-medium">Learned</dt>
              <dd className="whitespace-pre-line text-muted-foreground">{b.learning}</dd>
            </div>
          ) : null}
          {privateFields.reflection || privateFields.energy ? (
            <div className="rounded-md border border-dashed p-3">
              <dt className="flex items-center gap-2 font-medium">
                <LockIcon className="size-3.5" aria-hidden /> Private (only you)
              </dt>
              <dd className="text-muted-foreground">
                {privateFields.reflection}
                {privateFields.energy ? ` · Energy ${privateFields.energy}/5` : ""}
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">Checked in</Badge>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <PencilIcon data-icon="inline-start" />
            Edit (until the end of today)
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {!submitted ? (
        <div className="flex flex-wrap gap-2">
          {status === "snoozed" ? <Badge variant="muted">Snoozed for 2 hours</Badge> : <StatusButton slug={form.slug} op="snooze" label="Remind me in 2 hours" icon={<ClockIcon data-icon="inline-start" />} variant="ghost" />}
          <StatusButton slug={form.slug} op="not_working" label="Not working today" icon={<BedIcon data-icon="inline-start" />} variant="ghost" />
        </div>
      ) : null}
      <CheckinForm {...form} editing={Boolean(submitted)} onDone={submitted ? () => setEditing(false) : undefined} />
    </div>
  );
}
