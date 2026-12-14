"use client";

import { CheckCheckIcon, CheckIcon, UndoIcon } from "lucide-react";
import { useActionState, useEffect, useId } from "react";
import { toast } from "sonner";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ActionResult } from "@/server/errors";
import { holdAction, markReadAction, savePrefsAction } from "@/server/notifications/actions";
import { CATEGORIES, CHANNEL_LABELS, CHANNELS, type Category } from "@/server/notifications/types";
import type { NotificationPrefs } from "@/server/db/schema/notifications";

export function MarkReadButton({ slug, id, read }: { slug: string; id: string; read: boolean }) {
  const [state, action] = useActionState<ActionResult, FormData>(markReadAction, {});
  useEffect(() => {
    if (state.error) toast.error(state.error);
  }, [state]);
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="read" value={read ? "false" : "true"} />
      <PendingButton variant="ghost" size="sm">
        {id === "all" ? <CheckCheckIcon data-icon="inline-start" /> : read ? <UndoIcon data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
        {id === "all" ? "Mark all read" : read ? "Mark unread" : "Mark read"}
      </PendingButton>
    </form>
  );
}

export function PreferencesForm({
  slug,
  prefs,
  configured,
  teams,
}: {
  slug: string;
  prefs: NotificationPrefs;
  configured: Record<string, boolean>;
  teams: { id: string; name: string }[];
}) {
  const [state, action] = useActionState<ActionResult, FormData>(savePrefsAction, {});
  const qId = useId();
  const wId = useId();
  useEffect(() => {
    if (state.ok) toast.success("Notification preferences saved");
  }, [state]);
  return (
    <form action={action} className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      <FormError error={state.error} />
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              {CHANNELS.map((ch) => (
                <TableHead key={ch} className="text-center">
                  {CHANNEL_LABELS[ch]}
                  {!configured[ch] ? <span className="block text-[0.625rem] font-normal text-muted-foreground">Not configured</span> : null}
                </TableHead>
              ))}
              <TableHead>Timing</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(Object.keys(CATEGORIES) as Category[]).map((c) => (
              <TableRow key={c}>
                <TableCell className="whitespace-normal">
                  <span className="font-medium">{CATEGORIES[c].label}</span>
                  <span className="block text-xs text-muted-foreground">{CATEGORIES[c].description}</span>
                </TableCell>
                {CHANNELS.map((ch) => (
                  <TableCell key={ch} className="text-center">
                    <Checkbox name={`${c}:${ch}`} defaultChecked={prefs.categories[c]?.channels[ch]} aria-label={`${CATEGORIES[c].label} by ${CHANNEL_LABELS[ch]}`} />
                  </TableCell>
                ))}
                <TableCell>
                  <NativeSelect size="sm" name={`${c}:mode`} defaultValue={prefs.categories[c]?.mode ?? "immediate"} aria-label={`Timing for ${CATEGORIES[c].label}`}>
                    <NativeSelectOption value="immediate">Right away</NativeSelectOption>
                    <NativeSelectOption value="digest">Daily digest</NativeSelectOption>
                  </NativeSelect>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">Turning off &ldquo;In TrueZehn&rdquo; turns the category off everywhere. Channels marked Not configured are saved and start working once they&apos;re set up.</p>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Switch id={qId} name="quietEnabled" defaultChecked={prefs.quietHours.enabled} />
          <label htmlFor={qId} className="text-sm font-medium">
            Quiet hours
          </label>
          <label className="flex items-center gap-2 text-sm">
            from
            <input type="time" name="quietStart" defaultValue={prefs.quietHours.start} className="h-8 rounded-md border bg-transparent px-2 text-sm" aria-label="Quiet hours start" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            to
            <input type="time" name="quietEnd" defaultValue={prefs.quietHours.end} className="h-8 rounded-md border bg-transparent px-2 text-sm" aria-label="Quiet hours end" />
          </label>
        </div>
        {state.fieldErrors?.quiet ? <p className="text-sm text-destructive">{state.fieldErrors.quiet}</p> : null}
        <div className="flex items-center gap-3">
          <Switch id={wId} name="workingDaysOnly" defaultChecked={prefs.workingDaysOnly} />
          <label htmlFor={wId} className="text-sm font-medium">
            Only interrupt me on my working days
          </label>
        </div>
        <p className="text-xs text-muted-foreground">Uses your time zone and working days from your profile. Held notifications still appear in the notification centre, just without a ping.</p>
        {teams.length ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium">Mute teams</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {teams.map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm">
                  <Checkbox name="mutedTeams" value={t.id} defaultChecked={prefs.mutedTeams.includes(t.id)} />
                  {t.name}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
      </div>
      <PendingButton className="self-start" pendingLabel="Saving…">
        Save preferences
      </PendingButton>
    </form>
  );
}

export function HoldForm({ slug, what, until }: { slug: string; what: "focus" | "snooze"; until: string | null }) {
  const [state, action] = useActionState<ActionResult, FormData>(holdAction, {});
  useEffect(() => {
    if (state.ok) toast.success(what === "focus" ? "Focus mode updated" : "Snooze updated");
  }, [state, what]);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="what" value={what} />
      <NativeSelect size="sm" name="hours" defaultValue={until ? "0" : "2"} aria-label={what === "focus" ? "Focus mode length" : "Snooze length"}>
        {until ? <NativeSelectOption value="0">Turn off</NativeSelectOption> : null}
        <NativeSelectOption value="1">1 hour</NativeSelectOption>
        <NativeSelectOption value="2">2 hours</NativeSelectOption>
        <NativeSelectOption value="4">4 hours</NativeSelectOption>
        <NativeSelectOption value="24">Until tomorrow</NativeSelectOption>
      </NativeSelect>
      <PendingButton variant="outline" size="sm">
        {until ? "Update" : what === "focus" ? "Start focus mode" : "Snooze"}
      </PendingButton>
      {until ? <span className="text-xs text-muted-foreground">On until {until}</span> : null}
    </form>
  );
}
