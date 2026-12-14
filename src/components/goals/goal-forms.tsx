"use client";

import { ImageIcon, SparklesIcon } from "lucide-react";
import { AiLabel } from "@/components/shared/ai-label";
import { draftGoalUpdateAction } from "@/server/goals/ai-actions";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Markdown } from "@/components/shared/markdown";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { goalStatuses, type GoalCadence, type GoalStatus, type GoalType, type GoalVisibility, type ProgressMode } from "@/server/db/schema/goals";
import { createGoalAction, editGoalAction, goalOpAction, postUpdateAction, uploadGoalImageAction, type GoalFormState } from "@/server/goals/actions";
import { CADENCE_LABELS, STATUS_LABELS } from "@/server/goals/rules";

type Option = { id: string; label: string };

export type GoalFormDefaults = {
  goalId?: string;
  title: string;
  description: string;
  type: GoalType;
  ownerMemberId: string;
  teamId: string;
  visibility: GoalVisibility;
  progressMode: ProgressMode;
  startValue: string;
  targetValue: string;
  unit: string;
  startDate: string;
  dueDate: string;
  cadence: GoalCadence;
};

function Select({ name, label, value, options, error, description, onChange }: { name: string; label: string; value: string; options: Option[]; error?: string; description?: ReactNode; onChange?: (v: string) => void }) {
  const id = useId();
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} name={name} defaultValue={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined}>
        {options.map((o) => (
          <NativeSelectOption key={o.id} value={o.id}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

/** Create or edit a goal, objective or key result (FR-041, FR-042, FR-045). */
export function GoalForm({
  slug,
  d,
  people,
  teams,
  parent,
  onboarding,
}: {
  slug: string;
  d: GoalFormDefaults;
  people: { memberId: string; name: string }[];
  teams: { id: string; name: string }[];
  parent?: { id: string; title: string; depth: number } | null;
  onboarding?: { nextStep: string };
}) {
  const [state, action] = useActionState<GoalFormState, FormData>(d.goalId ? editGoalAction : createGoalAction, {});
  const v = (k: keyof GoalFormDefaults) => state.values?.[k] ?? String(d[k] ?? "");
  const [mode, setMode] = useState<string>(v("progressMode"));
  const descId = useId();
  const e = state.fieldErrors ?? {};
  const types: Option[] = parent ? [{ id: "key_result", label: "Key result" }, { id: "objective", label: "Objective (with its own key results)" }, { id: "goal", label: "Goal" }] : [{ id: "goal", label: "Goal" }, { id: "objective", label: "Objective (OKR)" }];
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      {d.goalId ? <input type="hidden" name="goalId" value={d.goalId} /> : null}
      {parent ? <input type="hidden" name="parentId" value={parent.id} /> : null}
      {onboarding ? (
        <>
          <input type="hidden" name="next" value="onboarding" />
          <input type="hidden" name="nextStep" value={onboarding.nextStep} />
        </>
      ) : null}
      <FormError error={state.error} />
      <FieldGroup>
        <TextField name="title" label={parent ? "Key result or sub-goal" : "Goal"} placeholder={parent ? "e.g. Cut onboarding time to 2 days" : "e.g. Make onboarding effortless"} required maxLength={160} defaultValue={v("title")} error={e.title} />
        <Field data-invalid={e.description ? true : undefined}>
          <FieldLabel htmlFor={descId}>Why it matters (optional, Markdown)</FieldLabel>
          <Textarea id={descId} name="description" rows={3} maxLength={5000} defaultValue={v("description")} />
          {e.description ? <FieldError>{e.description}</FieldError> : null}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {!d.goalId || d.type !== "key_result" || parent ? <Select name="type" label="Type" value={v("type")} options={types} /> : <input type="hidden" name="type" value="key_result" />}
          <Select name="ownerMemberId" label="Owner" value={v("ownerMemberId")} options={people.map((p) => ({ id: p.memberId, label: p.name }))} error={e.ownerMemberId} />
          <Select name="teamId" label="Team" value={v("teamId")} options={[{ id: "", label: "No team (personal or workspace)" }, ...teams.map((t) => ({ id: t.id, label: t.name }))]} error={e.teamId} />
          <Select
            name="visibility"
            label="Who can see it"
            value={v("visibility")}
            error={e.visibility}
            options={[
              { id: "team", label: "The team (and stakeholder teams)" },
              { id: "workspace", label: "Everyone in the workspace" },
              { id: "private", label: "Only the owner and me" },
            ]}
            description={parent ? "Never wider than the parent goal." : undefined}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            name="progressMode"
            label="How progress is measured"
            value={v("progressMode")}
            onChange={setMode}
            options={[
              { id: "manual", label: "Set it in each update (%)" },
              { id: "metric", label: "A number moving to a target" },
              { id: "rollup", label: "Average of its key results" },
            ]}
          />
          <Select name="cadence" label="Update reminders" value={v("cadence")} options={(Object.keys(CADENCE_LABELS) as GoalCadence[]).map((c) => ({ id: c, label: CADENCE_LABELS[c] }))} description="The owner gets a reminder when an update is due." />
        </div>
        {mode === "metric" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField name="startValue" label="Start" inputMode="decimal" defaultValue={v("startValue")} error={e.startValue} />
            <TextField name="targetValue" label="Target" inputMode="decimal" defaultValue={v("targetValue")} error={e.targetValue} />
            <TextField name="unit" label="Unit (optional)" placeholder="days, %, users" maxLength={20} defaultValue={v("unit")} />
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="startDate" label="Start date" type="date" defaultValue={v("startDate")} error={e.startDate} />
          <TextField name="dueDate" label="Due date (optional)" type="date" defaultValue={v("dueDate")} error={e.dueDate} />
        </div>
      </FieldGroup>
      <PendingButton className="self-start" pendingLabel="Saving…">
        {d.goalId ? "Save goal" : onboarding ? "Add goal and continue" : "Create goal"}
      </PendingButton>
    </form>
  );
}

/** Markdown update editor with image paste or upload, status, progress and confidence (FR-097). */
export function UpdateEditor({ slug, goalId, mode, current, unit, status, confidence }: { slug: string; goalId: string; mode: ProgressMode; current: number; unit: string | null; status: GoalStatus; confidence: number | null }) {
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState(false);
  const [draft, setDraft] = useState<{ status: GoalStatus; confidence: number; progress: number | null; source: "ai" | "rules"; model: string | null; message: string | null; n: number } | null>(null);
  const [state, action] = useActionState<GoalFormState, FormData>(async (prev, fd) => {
    const r = await postUpdateAction(prev, fd);
    if (r.ok) {
      setBody("");
      setPreview(false);
      setDraft(null);
    }
    return r;
  }, {});
  const [drafting, startDraft] = useTransition();
  const askDraft = () =>
    startDraft(async () => {
      const r = await draftGoalUpdateAction(slug, goalId);
      if ("error" in r) return void toast.error(r.error);
      setBody(r.body);
      setPreview(false);
      setDraft((d) => ({ status: r.status, confidence: r.confidence, progress: r.progress, source: r.source, model: r.model, message: r.message, n: (d?.n ?? 0) + 1 }));
    });
  const [uploading, setUploading] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const last = useRef<GoalFormState | null>(null);
  const bodyId = useId();
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Update published");
      router.refresh();
    }
  }, [state, router]);

  const insert = (text: string) => {
    const el = ref.current;
    const at = el?.selectionStart ?? body.length;
    const next = `${body.slice(0, at)}${text}${body.slice(el?.selectionEnd ?? at)}`;
    setBody(next);
    requestAnimationFrame(() => el?.setSelectionRange(at + text.length, at + text.length));
  };
  const upload = async (file: File) => {
    setUploading(true);
    const fd = new FormData();
    fd.set("workspace", slug);
    fd.set("file", file);
    const r = await uploadGoalImageAction(fd);
    setUploading(false);
    if (r.markdown) insert(`\n${r.markdown}\n`);
    else toast.error(r.error ?? "Upload failed.");
  };
  const e = state.fieldErrors ?? {};
  return (
    <form ref={formRef} action={action} noValidate className="flex flex-col gap-4" id="update">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="goalId" value={goalId} />
      <FormError error={state.error} />
      <Field data-invalid={e.body ? true : undefined}>
        <div className="flex items-center justify-between gap-2">
          <FieldLabel htmlFor={bodyId}>What moved, what&apos;s next, what&apos;s in the way</FieldLabel>
          <div className="flex gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={askDraft} disabled={drafting || uploading}>
              {drafting ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
              {drafting ? "Drafting…" : "Draft with AI"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? <Spinner data-icon="inline-start" /> : <ImageIcon data-icon="inline-start" />}
              Add image
            </Button>
            <Button type="button" variant="ghost" size="sm" aria-pressed={preview} onClick={() => setPreview((p) => !p)}>
              {preview ? "Edit" : "Preview"}
            </Button>
          </div>
        </div>
        {preview ? (
          <div className="min-h-28 rounded-md border p-3">{body.trim() ? <Markdown text={body} /> : <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>}</div>
        ) : (
          <Textarea
            ref={ref}
            id={bodyId}
            rows={6}
            maxLength={10000}
            value={body}
            onChange={(ev) => setBody(ev.target.value)}
            onPaste={(ev) => {
              const file = [...ev.clipboardData.files].find((f) => f.type.startsWith("image/"));
              if (file) {
                ev.preventDefault();
                void upload(file);
                return;
              }
              // Paste-expand: a pasted link on its own becomes a Markdown link.
              const text = ev.clipboardData.getData("text/plain").trim();
              if (/^https?:\/\/\S+$/.test(text)) {
                ev.preventDefault();
                const sel = body.slice(ref.current?.selectionStart ?? 0, ref.current?.selectionEnd ?? 0);
                insert(`[${sel || new URL(text).hostname.replace(/^www\./, "") + new URL(text).pathname.replace(/\/$/, "")}](${text})`);
              }
            }}
            onDrop={(ev) => {
              const file = [...ev.dataTransfer.files].find((f) => f.type.startsWith("image/"));
              if (file) {
                ev.preventDefault();
                void upload(file);
              }
            }}
            placeholder={"**Shipped** the new invite flow.\n- Next: measure drop-off\n- Blocked on: design review"}
          />
        )}
        <input type="hidden" name="body" value={body} />
        <input type="hidden" name="aiDrafted" value={draft?.source === "ai" ? "1" : "0"} />
        {draft ? (
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" role="status">
            {draft.source === "ai" && draft.model ? <AiLabel model={draft.model} generatedAt={new Date()} /> : <span>Built from the goal&apos;s linked work.</span>}
            <span>{draft.message ?? "A draft from the journal. Edit anything before you publish; status and confidence are suggestions."}</span>
          </p>
        ) : null}
        <FieldDescription>Markdown: **bold**, *italic*, - lists, [links](https://…). Paste or drop an image to add it.</FieldDescription>
        {e.body ? <FieldError>{e.body}</FieldError> : null}
      </Field>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-hidden onChange={(ev) => ev.target.files?.[0] && upload(ev.target.files[0])} />
      <div className="grid gap-4 sm:grid-cols-3" key={draft?.n ?? 0}>
        <Select name="status" label="Status" value={draft?.status ?? (status === "not_started" ? "on_track" : status)} options={goalStatuses.map((s) => ({ id: s, label: STATUS_LABELS[s] }))} />
        {mode === "metric" ? (
          <TextField name="currentValue" label={`Current value${unit ? ` (${unit})` : ""}`} inputMode="decimal" defaultValue={String(current)} error={e.currentValue} />
        ) : mode === "manual" ? (
          <TextField name="progress" label="Progress (%)" type="number" min={0} max={100} defaultValue={String(Math.round(draft?.progress ?? current))} error={e.progress} />
        ) : (
          <p className="self-end pb-2 text-sm text-muted-foreground">Progress rolls up from key results.</p>
        )}
        <Select
          name="confidence"
          label="Confidence"
          value={String(draft?.confidence ?? confidence ?? 7)}
          error={e.confidence}
          options={Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => ({ id: String(n), label: `${n}/10${n >= 8 ? " · confident" : n <= 3 ? " · worried" : ""}` }))}
        />
      </div>
      <PendingButton className="self-start" pendingLabel="Publishing…" disabled={uploading}>
        Publish update
      </PendingButton>
    </form>
  );
}

/** One-button goal operations (follow, archive, milestone done, unlink…). */
export function GoalOp({ slug, goalId, op, target, children, variant = "outline", confirmText, extra }: { slug: string; goalId: string; op: string; target?: string; children: ReactNode; variant?: "outline" | "ghost" | "default"; confirmText?: string; extra?: ReactNode }) {
  const [state, action] = useActionState<GoalFormState, FormData>(goalOpAction, {});
  const router = useRouter();
  const last = useRef<GoalFormState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      if (state.message && state.message !== "Saved") toast.success(state.message);
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  return (
    <form action={action} onSubmit={(e) => confirmText && !confirm(confirmText) && e.preventDefault()} className="contents">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="goalId" value={goalId} />
      <input type="hidden" name="op" value={op} />
      {target ? <input type="hidden" name="target" value={target} /> : null}
      {extra}
      <PendingButton variant={variant} size="sm">
        {children}
      </PendingButton>
    </form>
  );
}

/** A select plus a button, e.g. "Link work" or "Add contributor". */
export function GoalPick({ slug, goalId, op, label, options, button, empty }: { slug: string; goalId: string; op: string; label: string; options: Option[]; button: string; empty: string }) {
  const [state, action] = useActionState<GoalFormState, FormData>(goalOpAction, {});
  const router = useRouter();
  const last = useRef<GoalFormState | null>(null);
  const id = useId();
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  if (!options.length) return <p className="text-xs text-muted-foreground">{empty}</p>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="goalId" value={goalId} />
      <input type="hidden" name="op" value={op} />
      <Field className="min-w-48 flex-1">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <NativeSelect id={id} name="target" defaultValue={options[0].id}>
          {options.map((o) => (
            <NativeSelectOption key={o.id} value={o.id}>
              {o.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <PendingButton variant="outline" size="sm">
        {button}
      </PendingButton>
    </form>
  );
}

export function MilestoneForm({ slug, goalId }: { slug: string; goalId: string }) {
  const [k, setK] = useState(0);
  const [state, action] = useActionState<GoalFormState, FormData>(async (prev, fd) => {
    const r = await goalOpAction(prev, fd);
    if (r.ok) setK((n) => n + 1);
    return r;
  }, {});
  const router = useRouter();
  const last = useRef<GoalFormState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) router.refresh();
  }, [state, router]);
  return (
    <form key={k} action={action} noValidate className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="goalId" value={goalId} />
      <input type="hidden" name="op" value="milestone.add" />
      <div className="min-w-48 flex-1">
        <TextField name="title" label="New milestone" maxLength={160} error={state.fieldErrors?.title ?? state.error} />
      </div>
      <TextField name="dueOn" label="Due" type="date" />
      <PendingButton variant="outline" size="sm">
        Add
      </PendingButton>
    </form>
  );
}

export function StakeholderForm({ slug, goalId, teams, selected }: { slug: string; goalId: string; teams: { id: string; name: string }[]; selected: string[] }) {
  return (
    <GoalOp
      slug={slug}
      goalId={goalId}
      op="stakeholders"
      extra={
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">Stakeholder teams</legend>
          {teams.map((t) => (
            <label key={t.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="teamIds" value={t.id} defaultChecked={selected.includes(t.id)} className="size-4 accent-primary" />
              {t.name}
            </label>
          ))}
        </fieldset>
      }
    >
      Save stakeholder teams
    </GoalOp>
  );
}
