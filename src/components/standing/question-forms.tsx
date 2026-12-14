"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { questionOpAction, saveQuestionAction, type QState } from "@/server/standing/actions";
import { DAY_NAMES, LEAD_OPTIONS, PRESETS, type Preset } from "@/server/standing/rules";

export type QuestionDefaults = {
  questionId?: string;
  question: string;
  presetId: string;
  teamId: string;
  projectId: string;
  types: string;
  visibility: string;
  kind: "schedule" | "before_1on1";
  time: string;
  days: number[];
  timeZone: string;
  meetingDay: number;
  meetingTime: string;
  leadMinutes: number;
  inBrief: boolean;
  enabled: boolean;
};

const TYPE_OPTIONS = [
  ["", "Everything"],
  ["activity", "Work"],
  ["activity,memory", "Decisions and memory"],
  ["activity,checkin", "Work and check-ins"],
  ["checkin", "Check-ins"],
  ["goal,goal_update", "Goals"],
  ["learning,memory,checkin", "Learning"],
] as const;

const SLOTS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

function Sel({ name, label, value, onChange, children, description }: { name: string; label: string; value: string; onChange?: (v: string) => void; children: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} name={name} value={onChange ? value : undefined} defaultValue={onChange ? undefined : value} onChange={onChange ? (e) => onChange(e.target.value) : undefined}>
        {children}
      </NativeSelect>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}

/** Editor: question, scope, cadence or "before my 1:1", time slot; presets fill it in (FR-098). */
export function QuestionForm({ slug, d, teams, projects }: { slug: string; d: QuestionDefaults; teams: { id: string; name: string }[]; projects: { id: string; name: string }[] }) {
  const [state, action] = useActionState<QState, FormData>(saveQuestionAction, {});
  const [f, setF] = useState(d);
  const set = <K extends keyof QuestionDefaults>(k: K, v: QuestionDefaults[K]) => setF((x) => ({ ...x, [k]: v }));
  const qId = useId();
  const e = state.fieldErrors ?? {};
  const applyPreset = (p: Preset) => setF((x) => ({ ...x, presetId: p.id, question: p.question, types: p.types.join(","), kind: p.kind, time: p.kind === "schedule" ? p.time : x.time, days: p.kind === "schedule" ? p.days : x.days }));
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      {d.questionId ? <input type="hidden" name="questionId" value={d.questionId} /> : null}
      <input type="hidden" name="presetId" value={f.presetId} />
      <input type="hidden" name="timeZone" value={f.timeZone} />
      {!d.questionId ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Start from a preset</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <Button key={p.id} type="button" size="sm" variant={f.presetId === p.id ? "secondary" : "outline"} aria-pressed={f.presetId === p.id} onClick={() => applyPreset(p)}>
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      <FormError error={state.error} />
      <FieldGroup>
        <Field data-invalid={e.question ? true : undefined}>
          <FieldLabel htmlFor={qId}>Question</FieldLabel>
          <Textarea id={qId} name="question" rows={2} maxLength={300} value={f.question} onChange={(ev) => set("question", ev.target.value)} placeholder="e.g. What's blocking the Payments team?" />
          {e.question ? <FieldError>{e.question}</FieldError> : null}
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Sel name="types" label="Look in" value={f.types} onChange={(v) => set("types", v)}>
            {TYPE_OPTIONS.map(([v, l]) => (
              <NativeSelectOption key={v} value={v}>
                {l}
              </NativeSelectOption>
            ))}
          </Sel>
          <Sel name="teamId" label="Team" value={f.teamId} onChange={(v) => set("teamId", v)}>
            <NativeSelectOption value="">Any team I can see</NativeSelectOption>
            {teams.map((t) => (
              <NativeSelectOption key={t.id} value={t.id}>
                {t.name}
              </NativeSelectOption>
            ))}
          </Sel>
          <Sel name="projectId" label="Project" value={f.projectId} onChange={(v) => set("projectId", v)}>
            <NativeSelectOption value="">Any project</NativeSelectOption>
            {projects.map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.name}
              </NativeSelectOption>
            ))}
          </Sel>
        </div>
        <Sel name="kind" label="When" value={f.kind} onChange={(v) => set("kind", v as QuestionDefaults["kind"])}>
          <NativeSelectOption value="schedule">On a schedule</NativeSelectOption>
          <NativeSelectOption value="before_1on1">Before my weekly 1:1</NativeSelectOption>
        </Sel>
        {f.kind === "schedule" ? (
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <FieldSet>
              <FieldLegend variant="label">Days</FieldLegend>
              <div className="flex flex-wrap gap-3" role="group" aria-label="Days">
                {DAY_NAMES.map((n, i) => (
                  <Label key={n} className="flex items-center gap-1.5 font-normal">
                    <Checkbox name="days" value={String(i)} checked={f.days.includes(i)} onCheckedChange={(c) => set("days", c ? [...f.days, i].sort() : f.days.filter((x) => x !== i))} />
                    {n}
                  </Label>
                ))}
              </div>
              {e.days ? <FieldError>{e.days}</FieldError> : null}
            </FieldSet>
            <Sel name="time" label="Time" value={f.time} onChange={(v) => set("time", v)} description={f.timeZone}>
              {SLOTS.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {s}
                </NativeSelectOption>
              ))}
            </Sel>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <Sel name="meetingDay" label="1:1 day" value={String(f.meetingDay)} onChange={(v) => set("meetingDay", Number(v))}>
              {DAY_NAMES.map((n, i) => (
                <NativeSelectOption key={n} value={String(i)}>
                  {n}
                </NativeSelectOption>
              ))}
            </Sel>
            <Field>
              <FieldLabel htmlFor="meeting-time">1:1 time</FieldLabel>
              <Input id="meeting-time" name="meetingTime" type="time" step={900} value={f.meetingTime} onChange={(ev) => set("meetingTime", ev.target.value)} />
            </Field>
            <Sel name="leadMinutes" label="Send it" value={String(f.leadMinutes)} onChange={(v) => set("leadMinutes", Number(v))}>
              {LEAD_OPTIONS.map((l) => (
                <NativeSelectOption key={l} value={String(l)}>
                  {l >= 1440 ? "The day before" : l >= 60 ? `${l / 60} hour${l > 60 ? "s" : ""} before` : `${l} minutes before`}
                </NativeSelectOption>
              ))}
            </Sel>
            <input type="hidden" name="time" value={f.time} />
          </div>
        )}
        <Sel name="visibility" label="Who can subscribe" value={f.visibility} onChange={(v) => set("visibility", v)} description="Each subscriber gets an answer built only from what they can see when it's delivered.">
          <NativeSelectOption value="private">Only me</NativeSelectOption>
          <NativeSelectOption value="team">The team above</NativeSelectOption>
          <NativeSelectOption value="workspace">Anyone in the workspace</NativeSelectOption>
        </Sel>
        {e.visibility ? <p className="text-xs text-destructive">{e.visibility}</p> : null}
        {e.teamId ? <p className="text-xs text-destructive">{e.teamId}</p> : null}
        <div className="flex flex-wrap gap-6">
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox name="inBrief" checked={f.inBrief} onCheckedChange={(c) => set("inBrief", Boolean(c))} />
            Show the latest answer in my Morning Brief
          </Label>
          {d.questionId ? (
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={!f.enabled} onCheckedChange={(c) => set("enabled", !c)} />
              Pause deliveries
              {!f.enabled ? <input type="hidden" name="enabled" value="off" /> : null}
            </Label>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">Answers arrive as &ldquo;Briefs and reminders&rdquo; notifications, through the channels you chose for that category (in TrueZehn, push, email, Slack or Teams).</p>
      </FieldGroup>
      <PendingButton className="self-start" pendingLabel="Saving…">
        {d.questionId ? "Save question" : "Create standing question"}
      </PendingButton>
    </form>
  );
}

export function QuestionOp({ slug, questionId, op, children, variant = "outline", confirmText }: { slug: string; questionId: string; op: string; children: ReactNode; variant?: "outline" | "ghost" | "default"; confirmText?: string }) {
  const [state, action] = useActionState<QState, FormData>(questionOpAction, {});
  const router = useRouter();
  const last = useRef<QState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  return (
    <form action={action} className="contents" onSubmit={(ev) => confirmText && !confirm(confirmText) && ev.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="questionId" value={questionId} />
      <input type="hidden" name="op" value={op} />
      <PendingButton size="sm" variant={variant} pendingLabel={op === "answer-now" ? "Answering…" : undefined}>
        {children}
      </PendingButton>
    </form>
  );
}
