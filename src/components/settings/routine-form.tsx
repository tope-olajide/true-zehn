"use client";

import { SendIcon } from "lucide-react";
import { useActionState, useEffect, useId } from "react";
import { toast } from "sonner";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { TimeZoneSelect } from "@/components/shared/time-zone-select";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { WEEKDAYS } from "@/lib/time";
import type { ActionResult } from "@/server/errors";
import { saveDefaultsAction, saveRoutineAction, testBriefAction } from "@/server/schedules/actions";

const slots = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
const selectClass = "h-9 rounded-md border border-input bg-transparent px-2 text-sm dark:bg-input/30";

function TimeSelect({ name, value, label }: { name: string; value: string; label: string }) {
  return (
    <select name={name} defaultValue={value} aria-label={label} className={selectClass}>
      {slots.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}

function Days({ name, value, label }: { name: string; value: number[]; label: string }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label={label}>
      {WEEKDAYS.map((d, i) => (
        <label key={d} className="flex items-center gap-2 text-sm">
          <Checkbox name={name} value={String(i)} defaultChecked={value.includes(i)} />
          {d.slice(0, 3)}
        </label>
      ))}
    </div>
  );
}

export type RoutineValues = {
  timeZone: string;
  brief: { time: string; days: number[]; enabled: boolean; next: string | null };
  checkin: { time: string; days: number[]; enabled: boolean };
  planning: { enabled: boolean; weekday: string };
  recap: { enabled: boolean; weekday: string };
};

export function RoutineForm({ slug, v, next }: { slug: string; v: RoutineValues; next?: string }) {
  const [state, action] = useActionState<ActionResult, FormData>(saveRoutineAction, {});
  const ids = { brief: useId(), checkin: useId(), planning: useId(), recap: useId() };
  useEffect(() => {
    if (state.ok) toast.success("Morning routine saved");
  }, [state]);
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <FormError error={state.error} />
      <TimeZoneSelect name="timeZone" value={v.timeZone} error={state.fieldErrors?.timeZone} description="Your brief and reminders follow this zone, including daylight-saving changes." />
      <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Morning Brief</legend>
        <div className="flex items-center gap-3">
          <Switch id={ids.brief} name="briefEnabled" defaultChecked={v.brief.enabled} />
          <label htmlFor={ids.brief} className="text-sm">
            Write my brief and notify me at
          </label>
          <TimeSelect name="briefTime" value={v.brief.time} label="Brief time" />
        </div>
        <Days name="briefDays" value={v.brief.days} label="Brief days" />
        {state.fieldErrors?.briefDays ? <FieldError>{state.fieldErrors.briefDays}</FieldError> : null}
        <p className="text-xs text-muted-foreground">
          Pick one day for a weekly brief. If you haven&apos;t opened it 3 hours later, you get one reminder.{v.brief.next ? ` Next: ${v.brief.next}.` : ""}
        </p>
      </fieldset>
      <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Check-in reminder</legend>
        <div className="flex items-center gap-3">
          <Switch id={ids.checkin} name="checkinEnabled" defaultChecked={v.checkin.enabled} />
          <label htmlFor={ids.checkin} className="text-sm">
            Remind me at
          </label>
          <TimeSelect name="checkinTime" value={v.checkin.time} label="Check-in reminder time" />
        </div>
        <Days name="checkinDays" value={v.checkin.days} label="Check-in reminder days" />
        <p className="text-xs text-muted-foreground">Only if you haven&apos;t checked in. Skipped when you&apos;re on leave, on holidays, or marked not working.</p>
      </fieldset>
      <div className="flex items-center gap-3">
        <Switch id={ids.planning} name="planningEnabled" defaultChecked={v.planning.enabled} />
        <label htmlFor={ids.planning} className="text-sm">
          Weekly planning reminder ({v.planning.weekday} mornings)
        </label>
      </div>
      <div className="flex items-center gap-3">
        <Switch id={ids.recap} name="recapEnabled" defaultChecked={v.recap.enabled} />
        <label htmlFor={ids.recap} className="text-sm">
          Weekly recap of my work ({v.recap.weekday} at 16:00, private to me)
        </label>
      </div>
      <p className="text-xs text-muted-foreground">Delivered in TrueZehn now. Browser push, email, Teams and Slack follow your notification preferences once they&apos;re set up.</p>
      <PendingButton className="self-start" pendingLabel="Saving…">
        {next ? "Save and continue" : "Save routine"}
      </PendingButton>
    </form>
  );
}

export function TestBriefButton({ slug }: { slug: string }) {
  const [state, action] = useActionState<ActionResult & { message?: string }, FormData>(testBriefAction, {});
  useEffect(() => {
    if (state.message) toast.success(state.message);
    if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <PendingButton variant="outline" size="sm" pendingLabel="Writing…">
        <SendIcon data-icon="inline-start" />
        Send me a test brief now
      </PendingButton>
    </form>
  );
}

export function RoutineDefaultsForm({ slug, d }: { slug: string; d: { briefTime: string; briefDays: number[]; planningTime: string } }) {
  const [state, action] = useActionState<ActionResult & { message?: string }, FormData>(saveDefaultsAction, {});
  useEffect(() => {
    if (state.message) toast.success(state.message);
  }, [state]);
  return (
    <form action={action} className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <FormError error={state.error} />
      <label className="flex items-center gap-3 text-sm">
        Default brief time <TimeSelect name="briefTime" value={d.briefTime} label="Default brief time" />
      </label>
      <Days name="briefDays" value={d.briefDays} label="Default brief days" />
      <label className="flex items-center gap-3 text-sm">
        Weekly planning reminder at <TimeSelect name="planningTime" value={d.planningTime} label="Planning reminder time" />
      </label>
      <p className="text-xs text-muted-foreground">Applies to people who haven&apos;t chosen their own routine. Personal choices are never overwritten.</p>
      <PendingButton variant="outline" size="sm" className="self-start">
        Save defaults
      </PendingButton>
    </form>
  );
}
