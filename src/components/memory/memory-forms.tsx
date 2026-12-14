"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { memoryTypes, type MemoryType } from "@/server/db/schema/memory";
import { createMemoryAction, editMemoryAction, memoryOpAction, type MemoryState } from "@/server/memory/actions";
import { TEMPLATES } from "@/server/memory/rules";

type Opt = { id: string; label: string };

export type MemoryDefaults = {
  memoryId?: string;
  type: MemoryType;
  title: string;
  fields: Record<string, string>;
  teamId: string;
  projectId: string;
  visibility: string;
  topics: string;
  decidedOn: string;
  reviewOn: string;
  ownerMemberId: string;
  source?: string;
  supersedesId?: string;
  evidence?: string[];
};

function Sel({ name, label, value, options, error, description, onChange }: { name: string; label: string; value: string; options: Opt[]; error?: string; description?: ReactNode; onChange?: (v: string) => void }) {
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

function TemplateArea({ k, label, hint, rows, value, error, required }: { k: string; label: string; hint: string; rows?: number; value: string; error?: string; required?: boolean }) {
  const id = useId();
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        {label}
        {required ? null : <span className="font-normal text-muted-foreground"> (optional)</span>}
      </FieldLabel>
      <Textarea id={id} name={`f_${k}`} rows={rows ?? 3} maxLength={4000} defaultValue={value} placeholder={hint} />
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

/** Decision, lesson, process and context templates (UI spec §5.9). */
export function MemoryForm({ slug, d, teams, projects, people, evidence }: { slug: string; d: MemoryDefaults; teams: Opt[]; projects: Opt[]; people: Opt[]; evidence: { activity: Opt[]; learning: Opt[]; goal: Opt[] } | null }) {
  const [state, action] = useActionState<MemoryState, FormData>(d.memoryId ? editMemoryAction : createMemoryAction, {});
  const [type, setType] = useState<MemoryType>(d.type);
  const v = (k: string, fallback = "") => state.values?.[k] ?? fallback;
  const e = state.fieldErrors ?? {};
  const t = TEMPLATES[type];
  const picked = new Set(d.evidence ?? []);
  return (
    <form action={action} noValidate className="flex flex-col gap-6">
      <WorkspaceField slug={slug} />
      {d.memoryId ? <input type="hidden" name="memoryId" value={d.memoryId} /> : null}
      {d.source ? <input type="hidden" name="source" value={d.source} /> : null}
      {d.supersedesId ? <input type="hidden" name="supersedesId" value={d.supersedesId} /> : null}
      <input type="hidden" name="type" value={type} />
      {!d.memoryId && !d.supersedesId ? (
        <ToggleGroup type="single" variant="outline" size="sm" value={type} onValueChange={(x) => x && setType(x as MemoryType)} aria-label="Kind of record">
          {memoryTypes.map((m) => (
            <ToggleGroupItem key={m} value={m}>
              {TEMPLATES[m].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      <p className="text-sm text-muted-foreground">{t.description}</p>
      <FormError error={state.error} />
      <FieldGroup>
        <TextField name="title" label="Title" maxLength={160} required defaultValue={v("title", d.title)} error={e.title} placeholder={type === "decision" ? "e.g. Use Netlify Database for all team data" : type === "lesson" ? "e.g. Ship onboarding changes behind a flag" : ""} />
        {t.fields.map((f) => (
          <TemplateArea key={`${type}-${f.key}`} k={f.key} label={f.label} hint={f.hint} rows={f.rows} required={f.required} value={v(`f_${f.key}`, d.fields[f.key] ?? "")} error={e[f.key]} />
        ))}
        {type === "decision" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField name="decidedOn" label="Decided on" type="date" defaultValue={v("decidedOn", d.decidedOn)} />
            <TextField name="reviewOn" label="Review on (optional)" type="date" defaultValue={v("reviewOn", d.reviewOn)} error={e.reviewOn} />
            <Sel name="ownerMemberId" label="Owner" value={v("ownerMemberId", d.ownerMemberId)} options={people} />
          </div>
        ) : (
          <input type="hidden" name="ownerMemberId" value={d.ownerMemberId} />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Sel name="teamId" label="Team" value={v("teamId", d.teamId)} options={[{ id: "", label: "No team" }, ...teams]} error={e.teamId} />
          <Sel
            name="visibility"
            label="Who can see it"
            value={v("visibility", d.visibility)}
            error={e.visibility}
            options={[
              { id: "team", label: "The team" },
              { id: "workspace", label: "Everyone in the workspace" },
              { id: "private", label: "Only me" },
            ]}
          />
          <Sel name="projectId" label="Project (optional)" value={v("projectId", d.projectId)} options={[{ id: "", label: "None" }, ...projects]} error={e.projectId} />
          <TextField name="topics" label="Topics (comma separated)" defaultValue={v("topics", d.topics)} />
        </div>
        {evidence ? (
          <FieldSet>
            <FieldLegend variant="label">Evidence (optional)</FieldLegend>
            <FieldDescription>Records that back this up. People only see evidence they&apos;re allowed to see.</FieldDescription>
            {e.evidence ? <FieldError>{e.evidence}</FieldError> : null}
            <div className="grid max-h-64 gap-3 overflow-y-auto rounded-md border p-3 sm:grid-cols-3">
              {(["activity", "goal", "learning"] as const).map((k) => (
                <div key={k} className="flex flex-col gap-1.5">
                  <p className="text-xs font-medium text-muted-foreground">{k === "activity" ? "Recent work" : k === "goal" ? "Goals" : "Library"}</p>
                  {evidence[k].length ? (
                    evidence[k].map((o) => (
                      <label key={o.id} className="flex items-start gap-2 text-sm">
                        <input type="checkbox" name="evidence" value={`${k}:${o.id}`} defaultChecked={picked.has(`${k}:${o.id}`) || d.source === `${k}:${o.id}`} disabled={d.source === `${k}:${o.id}`} className="mt-1 size-4 accent-primary" />
                        <span className="line-clamp-2">{o.label}</span>
                      </label>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground">None</p>
                  )}
                </div>
              ))}
            </div>
          </FieldSet>
        ) : null}
      </FieldGroup>
      <PendingButton className="self-start" pendingLabel="Saving…">
        {d.memoryId ? "Save changes" : d.supersedesId ? "Save and replace the old record" : "Save to Memory"}
      </PendingButton>
    </form>
  );
}

export function MemoryOp({ slug, memoryId, op, target, children, variant = "outline", confirmText, extra }: { slug: string; memoryId: string; op: string; target?: string; children: ReactNode; variant?: "outline" | "ghost"; confirmText?: string; extra?: ReactNode }) {
  const [state, action] = useActionState<MemoryState, FormData>(memoryOpAction, {});
  const router = useRouter();
  const last = useRef<MemoryState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  return (
    <form action={action} className={extra ? "flex flex-wrap items-end gap-2" : "contents"} onSubmit={(e) => confirmText && !confirm(confirmText) && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="memoryId" value={memoryId} />
      <input type="hidden" name="op" value={op} />
      {target ? <input type="hidden" name="target" value={target} /> : null}
      {extra}
      <PendingButton size="sm" variant={variant}>
        {children}
      </PendingButton>
    </form>
  );
}

export function AddEvidence({ slug, memoryId, options }: { slug: string; memoryId: string; options: { activity: Opt[]; learning: Opt[]; goal: Opt[] } }) {
  const id = useId();
  const all = [...options.activity.map((o) => ({ id: `activity:${o.id}`, label: `Work · ${o.label}` })), ...options.goal.map((o) => ({ id: `goal:${o.id}`, label: `Goal · ${o.label}` })), ...options.learning.map((o) => ({ id: `learning:${o.id}`, label: `Library · ${o.label}` }))];
  if (!all.length) return null;
  return (
    <MemoryOp
      slug={slug}
      memoryId={memoryId}
      op="evidence.add"
      extra={
        <Field className="min-w-48 flex-1">
          <FieldLabel htmlFor={id}>Add evidence</FieldLabel>
          <NativeSelect id={id} name="target">
            {all.map((o) => (
              <NativeSelectOption key={o.id} value={o.id}>
                {o.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      }
    >
      Add
    </MemoryOp>
  );
}
