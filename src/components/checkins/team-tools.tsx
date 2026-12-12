"use client";

import { ArchiveIcon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useTransition } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { WEEKDAYS } from "@/lib/time";
import { highlightsAction, questionAction, scheduleAction } from "@/server/checkins/actions";
import type { ActionResult } from "@/server/errors";

export function HighlightsButton({ slug, teamId, date, label }: { slug: string; teamId: string; date: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await highlightsAction(slug, teamId, date);
          toast[r.ok ? "success" : "info"](r.message);
          router.refresh();
        })
      }
    >
      {pending ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
      {pending ? "Reading check-ins…" : label}
    </Button>
  );
}

function useToastResult(state: ActionResult, ok: string) {
  useEffect(() => {
    if (state.ok) toast.success(ok);
    if (state.error) toast.error(state.error);
  }, [state, ok]);
}

export function QuestionsManager({ slug, teamId, questions }: { slug: string; teamId: string; questions: { id: string; text: string }[] }) {
  const [addState, add] = useActionState<ActionResult, FormData>(questionAction, {});
  const [archState, archive] = useActionState<ActionResult, FormData>(questionAction, {});
  const form = useRef<HTMLFormElement>(null);
  useToastResult(archState, "Question removed");
  useEffect(() => {
    if (addState.ok) {
      toast.success("Question added");
      form.current?.reset();
    }
  }, [addState]);
  return (
    <div className="flex flex-col gap-3">
      {questions.length ? (
        <ul className="flex flex-col gap-1">
          {questions.map((q) => (
            <li key={q.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1">{q.text}</span>
              <form action={archive}>
                <WorkspaceField slug={slug} />
                <input type="hidden" name="op" value="archive" />
                <input type="hidden" name="questionId" value={q.id} />
                <PendingButton variant="ghost" size="icon-xs" aria-label={`Remove question: ${q.text}`}>
                  <ArchiveIcon />
                </PendingButton>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Everyone answers progress, plan and blockers. Add up to 5 team questions.</p>
      )}
      <form ref={form} action={add} className="flex items-end gap-2">
        <WorkspaceField slug={slug} />
        <input type="hidden" name="teamId" value={teamId} />
        <div className="flex-1">
          <TextField name="text" label="New question" placeholder="e.g. What should we demo on Friday?" maxLength={160} error={addState.fieldErrors?.text ?? addState.error} />
        </div>
        <PendingButton variant="outline">Add</PendingButton>
      </form>
    </div>
  );
}

export function ScheduleForm({ slug, teamId, days, dueTime }: { slug: string; teamId: string; days: number[]; dueTime: string }) {
  const [state, action] = useActionState<ActionResult, FormData>(scheduleAction, {});
  useToastResult(state, "Check-in schedule saved");
  const timeId = useId();
  return (
    <form action={action} className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="teamId" value={teamId} />
      <FieldSet>
        <FieldLegend variant="label">Check-in days</FieldLegend>
        <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Check-in days">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <Checkbox name="days" value={String(i)} defaultChecked={days.includes(i)} />
              {d.slice(0, 3)}
            </label>
          ))}
        </div>
        {state.fieldErrors?.days ? <FieldError>{state.fieldErrors.days}</FieldError> : null}
      </FieldSet>
      <Field className="max-w-40" data-invalid={state.fieldErrors?.dueTime ? true : undefined}>
        <label htmlFor={timeId} className="text-sm font-medium">
          Due by (each person&apos;s local time)
        </label>
        <input
          id={timeId}
          name="dueTime"
          type="time"
          defaultValue={dueTime}
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
        {state.fieldErrors?.dueTime ? <FieldError>{state.fieldErrors.dueTime}</FieldError> : null}
      </Field>
      <PendingButton variant="outline" size="sm" className="self-start">
        Save schedule
      </PendingButton>
    </form>
  );
}
