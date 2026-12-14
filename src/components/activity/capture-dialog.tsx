"use client";

import { PencilLineIcon } from "lucide-react";
import { useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { captureAction, captureOptionsAction, type CaptureOptions } from "@/server/activity/actions";
import { KIND_HINTS, KIND_LABELS } from "@/server/activity/schema";
import type { ActionResult } from "@/server/errors";

export const OPEN_CAPTURE_EVENT = "truezehn:open-capture";

/** Opens the capture dialog from anywhere (jump menu, empty states). */
export function openCapture(kind?: keyof typeof KIND_LABELS) {
  window.dispatchEvent(new CustomEvent(OPEN_CAPTURE_EVENT, { detail: { kind } }));
}

function Select({ id, label, name, error, description, children, defaultValue, onChange }: {
  id: string;
  label: string;
  name: string;
  error?: string;
  description?: string;
  children: React.ReactNode;
  defaultValue?: string;
  onChange?: (v: string) => void;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} name={name} defaultValue={defaultValue} aria-invalid={error ? true : undefined} onChange={onChange ? (e) => onChange(e.currentTarget.value) : undefined}>
        {children}
      </NativeSelect>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

function CaptureForm({ slug, options, initialKind, onDone }: { slug: string; options: CaptureOptions; initialKind: string; onDone: () => void }) {
  const [state, action] = useActionState<ActionResult, FormData>(captureAction, {});
  // One key per opened form: a double submit or retry inserts the record once.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [kind, setKind] = useState(state.values?.kind ?? initialKind);
  const [teamId, setTeamId] = useState(state.values?.teamId ?? options.teams[0]?.id ?? "");
  const [projectId, setProjectId] = useState(state.values?.projectId ?? "");
  const ids = { kind: useId(), body: useId(), team: useId(), vis: useId(), project: useId(), who: useId(), follows: useId() };
  const fe = state.fieldErrors ?? {};
  const v = state.values;

  useEffect(() => {
    if (state.ok) {
      toast.success("Logged. It's in the Morning Brief for people who can see it.");
      onDone();
    }
  }, [state, onDone]);

  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <FormError error={state.error} />
      <FieldGroup className="gap-4">
        <Select id={ids.kind} label="What kind of update?" name="kind" defaultValue={kind} onChange={setKind} error={fe.kind} description={KIND_HINTS[kind as keyof typeof KIND_HINTS]}>
          {Object.entries(KIND_LABELS).map(([k, label]) => (
            <NativeSelectOption key={k} value={k}>
              {label}
            </NativeSelectOption>
          ))}
        </Select>
        <TextField name="title" label="Summary" required autoFocus maxLength={160} placeholder="e.g. Shipped the new onboarding flow" defaultValue={v?.title} error={fe.title} />
        <Field data-invalid={fe.body ? true : undefined}>
          <FieldLabel htmlFor={ids.body}>Details (optional)</FieldLabel>
          <Textarea id={ids.body} name="body" rows={3} maxLength={4000} defaultValue={v?.body} />
          {fe.body ? <FieldError>{fe.body}</FieldError> : null}
        </Field>
        {kind === "blocker" || kind === "action" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select id={ids.who} label={kind === "blocker" ? "Waiting on" : "Owner"} name="assigneeMemberId" defaultValue={v?.assigneeMemberId ?? ""} error={fe.assigneeMemberId}>
              <NativeSelectOption value="">{kind === "blocker" ? "Nobody in particular" : "Me"}</NativeSelectOption>
              {options.people.map((p) => (
                <NativeSelectOption key={p.memberId} value={p.memberId}>
                  {p.name}
                  {p.username ? ` (@${p.username})` : ""}
                </NativeSelectOption>
              ))}
            </Select>
            {kind === "action" ? <TextField name="dueOn" label="Due (optional)" type="date" defaultValue={v?.dueOn} error={fe.dueOn} /> : null}
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select id={ids.team} label="Team" name="teamId" defaultValue={teamId} onChange={setTeamId} error={fe.teamId}>
            <NativeSelectOption value="">No team</NativeSelectOption>
            {options.teams.map((t) => (
              <NativeSelectOption key={t.id} value={t.id}>
                {t.name}
              </NativeSelectOption>
            ))}
          </Select>
          <Select
            key={teamId ? "t" : "n"}
            id={ids.vis}
            label="Who can see it"
            name="visibility"
            defaultValue={v?.visibility ?? (teamId ? "team" : "workspace")}
            error={fe.visibility}
          >
            {teamId ? <NativeSelectOption value="team">My team</NativeSelectOption> : null}
            <NativeSelectOption value="workspace">Everyone in the workspace</NativeSelectOption>
            <NativeSelectOption value="private">Only me</NativeSelectOption>
          </Select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select id={ids.project} label="Project (optional)" name="projectId" defaultValue={projectId} onChange={setProjectId} error={fe.projectId}>
            <NativeSelectOption value="">None</NativeSelectOption>
            {options.projects.map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.name}
              </NativeSelectOption>
            ))}
          </Select>
          {projectId ? null : <TextField name="newProjectName" label="Or start a new project" maxLength={60} placeholder="Project name" defaultValue={v?.newProjectName} error={fe.newProjectName} />}
        </div>
        <TextField name="url" label="Link (optional)" type="url" inputMode="url" placeholder="https://…" defaultValue={v?.url} error={fe.url} />
        {options.recent.length ? (
          <Select id={ids.follows} label="Follows up on (optional)" name="followsUpId" defaultValue={v?.followsUpId ?? ""} error={fe.followsUpId}>
            <NativeSelectOption value="">Nothing</NativeSelectOption>
            {options.recent.map((r) => (
              <NativeSelectOption key={r.id} value={r.id}>
                {r.title}
              </NativeSelectOption>
            ))}
          </Select>
        ) : null}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <PendingButton pendingLabel="Saving…">Log it</PendingButton>
      </DialogFooter>
    </form>
  );
}

/** "Log work": manual capture into the one activity model (FR-024). Options load when it opens. */
export function CaptureDialog({ slug, canWrite }: { slug: string; canWrite: boolean }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>("progress");
  const [options, setOptions] = useState<CaptureOptions | null>(null);
  const [error, setError] = useState<string>();
  const [round, setRound] = useState(0);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setKind((e as CustomEvent<{ kind?: string }>).detail?.kind ?? "progress");
      setOpen(true);
    };
    window.addEventListener(OPEN_CAPTURE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CAPTURE_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    let live = true;
    captureOptionsAction(slug).then((r) => {
      if (!live) return;
      if ("error" in r) setError(r.error);
      else setOptions(r);
    });
    return () => {
      live = false;
    };
  }, [open, slug]);

  if (!canWrite) return null;
  return (
    <>
      <Button size="sm" onClick={() => openCapture()}>
        <PencilLineIcon data-icon="inline-start" />
        <span className="hidden sm:inline">Log work</span>
        <span className="sr-only sm:hidden">Log work</span>
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setRound((r) => r + 1);
        }}
      >
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Log work</DialogTitle>
            <DialogDescription>Record what moved, a decision, a blocker, or a plan. It feeds the Morning Brief for people who can see it.</DialogDescription>
          </DialogHeader>
          {error ? (
            <FormError error={error} />
          ) : options ? (
            <CaptureForm
              key={round}
              slug={slug}
              options={options}
              initialKind={kind}
              onDone={() => {
                setOpen(false);
                setRound((r) => r + 1);
              }}
            />
          ) : (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" role="status">
              <Spinner /> Loading your teams and projects…
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
