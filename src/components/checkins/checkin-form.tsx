"use client";

import { LockIcon, PlusIcon, SparklesIcon, UsersIcon } from "lucide-react";
import { useActionState, useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { draftAction, saveCheckinAction } from "@/server/checkins/actions";
import type { ActionResult } from "@/server/errors";
import { DictationButton } from "./dictation";

export type CheckinDefaults = {
  teamId: string | null;
  progress: string | null;
  plan: string | null;
  blockers: { text: string; waitingOnMemberId: string | null }[];
  learning: string | null;
  reflection: string | null;
  energy: number | null;
  visibility: "team" | "workspace";
};

type Props = {
  slug: string;
  date: string;
  teams: { id: string; name: string }[];
  people: { memberId: string; name: string }[];
  followUp: { id: string; text: string }[];
  questions: { id: string; teamId: string; text: string }[];
  answers: Record<string, string>;
  suggestions: { id: string; title: string; kind: string }[];
  attached: string[] | null; // null = new check-in: attach all suggestions by default
  defaults: CheckinDefaults;
  editing: boolean;
  onDone?: () => void;
};

function Shared({ visibility }: { visibility: "team" | "workspace" }) {
  return (
    <Badge variant="outline" className="font-normal">
      <UsersIcon data-icon="inline-start" aria-hidden />
      {visibility === "team" ? "Shared with your team" : "Shared with the workspace"}
    </Badge>
  );
}

function PrivateBadge() {
  return (
    <Badge variant="outline" className="font-normal">
      <LockIcon data-icon="inline-start" aria-hidden />
      Private: only you
    </Badge>
  );
}

export function CheckinForm(p: Props) {
  const [state, action] = useActionState<ActionResult, FormData>(saveCheckinAction, {});
  const [teamId, setTeamId] = useState(p.defaults.teamId ?? p.teams[0]?.id ?? "");
  const [visibility, setVisibility] = useState<"team" | "workspace">(teamId ? p.defaults.visibility : "workspace");
  const [blockerCount, setBlockerCount] = useState(Math.max(1, p.defaults.blockers.length));
  const [drafting, startDraft] = useTransition();
  const ids = { progress: useId(), plan: useId(), learning: useId(), reflection: useId(), team: useId(), vis: useId() };
  const effectiveVis = teamId ? visibility : "workspace";

  useEffect(() => {
    if (state.ok) {
      toast.success(p.editing ? "Check-in updated" : "Checked in. Your plan and blockers are in your team's Morning Brief.");
      p.onDone?.();
    }
  }, [state, p]);

  const draft = () =>
    startDraft(async () => {
      const r = await draftAction(p.slug);
      if ("error" in r) return void toast.error(r.error);
      const progress = document.getElementById(ids.progress) as HTMLTextAreaElement;
      const plan = document.getElementById(ids.plan) as HTMLTextAreaElement;
      if (r.progress) progress.value = r.progress;
      if (r.plan && !plan.value.trim()) plan.value = r.plan;
      toast[r.source === "ai" ? "success" : "info"](r.message ?? (r.source === "ai" ? "Drafted from your work. Edit it before you check in." : "Drafted from your work."));
    });

  const teamQuestions = p.questions.filter((q) => q.teamId === teamId);
  const fe = state.fieldErrors ?? {};

  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={p.slug} />
      <input type="hidden" name="date" value={p.date} />
      <FormError error={state.error} />

      {p.followUp.length ? (
        <FieldSet>
          <FieldLegend>Follow up on your last plan</FieldLegend>
          <FieldDescription>Carried items move into today&apos;s plan.</FieldDescription>
          <ul className="flex flex-col gap-3">
            {p.followUp.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center">
                <span className="flex-1 text-sm">{f.text}</span>
                <RadioGroup name={`followup_${f.id}`} defaultValue="done" className="flex gap-4" aria-label={`Follow-up for ${f.text}`}>
                  {(
                    [
                      ["done", "Done"],
                      ["carried", "Carry over"],
                      ["dropped", "Drop"],
                    ] as const
                  ).map(([v, label]) => (
                    <label key={v} className="flex items-center gap-1.5 text-sm">
                      <RadioGroupItem value={v} aria-label={`${label}: ${f.text}`} />
                      {label}
                    </label>
                  ))}
                </RadioGroup>
              </li>
            ))}
          </ul>
        </FieldSet>
      ) : null}

      <FieldGroup>
        <Field data-invalid={fe.progress ? true : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FieldLabel htmlFor={ids.progress}>What did you get done?</FieldLabel>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="xs" onClick={draft} disabled={drafting}>
                {drafting ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
                Draft from my work
              </Button>
              <DictationButton targetId={ids.progress} label="progress" />
            </div>
          </div>
          <Textarea id={ids.progress} name="progress" rows={4} maxLength={4000} defaultValue={p.defaults.progress ?? ""} />
          <Shared visibility={effectiveVis} />
          {fe.progress ? <FieldError>{fe.progress}</FieldError> : null}
        </Field>

        {p.suggestions.length ? (
          <FieldSet>
            <FieldLegend variant="label">Attach your logged work</FieldLegend>
            <FieldDescription>Untick anything that doesn&apos;t belong with this check-in.</FieldDescription>
            <ul className="flex flex-col gap-1.5">
              {p.suggestions.map((s) => (
                <li key={s.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="attach" value={s.id} defaultChecked={p.attached ? p.attached.includes(s.id) : true} />
                    {s.title}
                  </label>
                </li>
              ))}
            </ul>
          </FieldSet>
        ) : null}

        <Field data-invalid={fe.plan ? true : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FieldLabel htmlFor={ids.plan}>What&apos;s your plan for today?</FieldLabel>
            <DictationButton targetId={ids.plan} label="plan" />
          </div>
          <Textarea id={ids.plan} name="plan" rows={3} maxLength={2000} placeholder="One item per line" defaultValue={p.defaults.plan ?? ""} />
          <FieldDescription>Teammates see your plan under What&apos;s next in their Morning Brief.</FieldDescription>
          <Shared visibility={effectiveVis} />
          {fe.plan ? <FieldError>{fe.plan}</FieldError> : null}
        </Field>

        <FieldSet>
          <FieldLegend variant="label">Anything blocking you?</FieldLegend>
          <FieldDescription>Name who you&apos;re waiting on: it goes to the top of their Morning Brief.</FieldDescription>
          {Array.from({ length: blockerCount }, (_, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_14rem]">
              <Field>
                <FieldLabel htmlFor={`blocker_${i}`} className="sr-only">
                  Blocker {i + 1}
                </FieldLabel>
                <Textarea id={`blocker_${i}`} name={`blocker_${i}`} rows={1} maxLength={500} placeholder="e.g. Waiting on API keys" defaultValue={p.defaults.blockers[i]?.text ?? ""} />
              </Field>
              <Field>
                <FieldLabel htmlFor={`blocker_who_${i}`} className="sr-only">
                  Waiting on (blocker {i + 1})
                </FieldLabel>
                <NativeSelect id={`blocker_who_${i}`} name={`blocker_who_${i}`} defaultValue={p.defaults.blockers[i]?.waitingOnMemberId ?? ""}>
                  <NativeSelectOption value="">Waiting on nobody in particular</NativeSelectOption>
                  {p.people.map((m) => (
                    <NativeSelectOption key={m.memberId} value={m.memberId}>
                      Waiting on {m.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          ))}
          {blockerCount < 5 ? (
            <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setBlockerCount((n) => n + 1)}>
              <PlusIcon data-icon="inline-start" />
              Add another blocker
            </Button>
          ) : null}
          <Shared visibility={effectiveVis} />
          {fe.blockers ? <FieldError>{fe.blockers}</FieldError> : null}
        </FieldSet>

        {teamQuestions.map((q) => (
          <Field key={q.id}>
            <FieldLabel htmlFor={`answer_${q.id}`}>{q.text}</FieldLabel>
            <Textarea id={`answer_${q.id}`} name={`answer_${q.id}`} rows={2} maxLength={1000} defaultValue={p.answers[q.id] ?? ""} />
            <Shared visibility={effectiveVis} />
          </Field>
        ))}

        <Field>
          <FieldLabel htmlFor={ids.learning}>Something you learned (optional)</FieldLabel>
          <Textarea id={ids.learning} name="learning" rows={2} maxLength={2000} defaultValue={p.defaults.learning ?? ""} />
          <Shared visibility={effectiveVis} />
        </Field>

        <FieldSet className="rounded-lg border border-dashed p-4">
          <FieldLegend variant="label" className="flex items-center gap-2">
            <LockIcon className="size-4" aria-hidden /> Private reflection (optional)
          </FieldLegend>
          <FieldDescription>Only you ever see this. It&apos;s never shown to leads or admins and never sent to AI.</FieldDescription>
          <Field>
            <FieldLabel htmlFor={ids.reflection} className="sr-only">
              Private reflection
            </FieldLabel>
            <Textarea id={ids.reflection} name="reflection" rows={2} maxLength={2000} defaultValue={p.defaults.reflection ?? ""} placeholder="How are things going, honestly?" />
          </Field>
          <Field>
            <span id={`${ids.reflection}-energy`} className="text-sm font-medium">
              Energy today
            </span>
            <RadioGroup name="energy" defaultValue={p.defaults.energy ? String(p.defaults.energy) : undefined} className="flex flex-wrap gap-4" aria-labelledby={`${ids.reflection}-energy`}>
              {["1", "2", "3", "4", "5"].map((v) => (
                <label key={v} className="flex items-center gap-1.5 text-sm">
                  <RadioGroupItem value={v} aria-label={`Energy ${v} of 5`} />
                  {v}
                </label>
              ))}
            </RadioGroup>
          </Field>
          <PrivateBadge />
        </FieldSet>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={ids.team}>Team</FieldLabel>
            <NativeSelect id={ids.team} name="teamId" value={teamId} onChange={(e) => setTeamId(e.currentTarget.value)}>
              {p.teams.map((t) => (
                <NativeSelectOption key={t.id} value={t.id}>
                  {t.name}
                </NativeSelectOption>
              ))}
              <NativeSelectOption value="">No team</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.vis}>Who can see the shared parts</FieldLabel>
            <NativeSelect id={ids.vis} name="visibility" value={effectiveVis} onChange={(e) => setVisibility(e.currentTarget.value as "team" | "workspace")} disabled={!teamId}>
              {teamId ? <NativeSelectOption value="team">My team</NativeSelectOption> : null}
              <NativeSelectOption value="workspace">Everyone in the workspace</NativeSelectOption>
            </NativeSelect>
            {!teamId ? <input type="hidden" name="visibility" value="workspace" /> : null}
          </Field>
        </div>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <PendingButton pendingLabel="Saving…">{p.editing ? "Save changes" : "Check in"}</PendingButton>
        {p.editing && p.onDone ? (
          <Button type="button" variant="ghost" onClick={p.onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
