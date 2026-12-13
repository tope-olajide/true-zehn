"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { insightOpAction, type InsightState } from "@/server/insights/actions";

type Opt = { id: string; name: string };

function useOp() {
  const [state, action] = useActionState<InsightState, FormData>(insightOpAction, {});
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const last = useRef<InsightState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      form.current?.reset();
      router.refresh();
    } else if (state.error && !state.fieldErrors) toast.error(state.error);
  }, [state, router]);
  return { state, action, form };
}

function Hidden({ slug, op, extra }: { slug: string; op: string; extra?: Record<string, string> }) {
  return (
    <>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="op" value={op} />
      {Object.entries(extra ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );
}

function Text({ id, name, label, error, ...rest }: { id: string; name: string; label: string; error?: string } & React.ComponentProps<typeof Input>) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} name={name} aria-invalid={error ? true : undefined} {...rest} />
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

function Select({ id, name, label, children, error }: { id: string; name: string; label: string; children: ReactNode; error?: string }) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} name={name}>
        {children}
      </NativeSelect>
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

export function MarkerForm({ slug, teams, today }: { slug: string; teams: Opt[]; today: string }) {
  const { state, action, form } = useOp();
  return (
    <form ref={form} action={action} noValidate className="flex flex-col gap-3">
      <Hidden slug={slug} op="marker.add" />
      <FormError error={state.fieldErrors ? undefined : state.error} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Text id="mk-title" name="title" label="What changed" placeholder="Async standups" maxLength={120} error={state.fieldErrors?.title} />
        <Text id="mk-date" name="onDate" label="From" type="date" defaultValue={today} error={state.fieldErrors?.onDate} />
        <Select id="mk-team" name="teamId" label="For" error={state.fieldErrors?.teamId}>
          <NativeSelectOption value="">The whole workspace</NativeSelectOption>
          {teams.map((t) => (
            <NativeSelectOption key={t.id} value={t.id}>
              {t.name}
            </NativeSelectOption>
          ))}
        </Select>
      </div>
      <Text id="mk-note" name="note" label="Note (optional)" placeholder="Standups move to written check-ins on Mondays and Thursdays" maxLength={500} />
      <PendingButton size="sm" variant="outline" className="self-start">
        Add marker
      </PendingButton>
    </form>
  );
}

export function SaveViewForm({ slug, query }: { slug: string; query: string }) {
  const { state, action, form } = useOp();
  return (
    <form ref={form} action={action} noValidate className="flex flex-wrap items-end gap-2">
      <Hidden slug={slug} op="view.save" extra={{ query }} />
      <div className="min-w-48 flex-1">
        <Text id="iv-name" name="name" label="Save these filters as a view" placeholder="Platform team, this quarter" maxLength={60} error={state.fieldErrors?.name ?? (state.fieldErrors ? undefined : state.error)} />
      </div>
      <PendingButton size="sm" variant="outline">
        Save view
      </PendingButton>
    </form>
  );
}

export function MetricForm({ slug, projects, canShare }: { slug: string; projects: Opt[]; canShare: boolean }) {
  const { state, action, form } = useOp();
  return (
    <form ref={form} action={action} noValidate className="flex flex-col gap-3">
      <Hidden slug={slug} op="metric.add" />
      <FormError error={state.fieldErrors ? undefined : state.error} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Text id="cm-name" name="name" label="Name" placeholder="Releases from GitHub" maxLength={60} error={state.fieldErrors?.name} />
        <Select id="cm-kind" name="kind" label="Category" error={state.fieldErrors?.kind}>
          <NativeSelectOption value="">Any category</NativeSelectOption>
          <NativeSelectOption value="shipped">Shipped</NativeSelectOption>
          <NativeSelectOption value="progress">Progress</NativeSelectOption>
          <NativeSelectOption value="decision">Decision</NativeSelectOption>
          <NativeSelectOption value="blocker">Blocker</NativeSelectOption>
          <NativeSelectOption value="plan">Plan</NativeSelectOption>
          <NativeSelectOption value="action">Action</NativeSelectOption>
        </Select>
        <Select id="cm-source" name="source" label="Source">
          <NativeSelectOption value="">Any source</NativeSelectOption>
          <NativeSelectOption value="manual">Logged by hand</NativeSelectOption>
          <NativeSelectOption value="github">GitHub</NativeSelectOption>
          <NativeSelectOption value="agent">Agents (API)</NativeSelectOption>
          <NativeSelectOption value="checkin">Check-ins</NativeSelectOption>
        </Select>
        <Select id="cm-project" name="projectId" label="Project" error={state.fieldErrors?.projectId}>
          <NativeSelectOption value="">Any project</NativeSelectOption>
          {projects.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.name}
            </NativeSelectOption>
          ))}
        </Select>
        <Select id="cm-actor" name="actorType" label="By">
          <NativeSelectOption value="any">People and agents</NativeSelectOption>
          <NativeSelectOption value="human">People</NativeSelectOption>
          <NativeSelectOption value="agent">Agents</NativeSelectOption>
        </Select>
        {canShare ? (
          <Select id="cm-vis" name="visibility" label="Who sees it">
            <NativeSelectOption value="private">Only me</NativeSelectOption>
            <NativeSelectOption value="workspace">Everyone (each counts what they can see)</NativeSelectOption>
          </Select>
        ) : (
          <input type="hidden" name="visibility" value="private" />
        )}
      </div>
      <PendingButton size="sm" variant="outline" className="self-start">
        Add metric
      </PendingButton>
    </form>
  );
}

export function DeleteOp({ slug, op, id, label }: { slug: string; op: string; id: string; label: string }) {
  const { action } = useOp();
  return (
    <form action={action}>
      <Hidden slug={slug} op={op} extra={{ id }} />
      <PendingButton size="icon-sm" variant="ghost" aria-label={label} title={label}>
        <Trash2Icon />
      </PendingButton>
    </form>
  );
}
