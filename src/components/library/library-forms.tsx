"use client";

import { HighlighterIcon, LinkIcon, NotebookPenIcon, PlusIcon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/auth/form-fields";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { learningTypes, type LearningType } from "@/server/db/schema/library";
import { captureLearningAction, libraryOpAction, summarizeAction, updateItemAction, type LibState } from "@/server/library/actions";
import { TYPE_LABELS } from "@/server/library/rules";

type Opt = { id: string; name: string };

function Sel({ name, label, value, children, error, description, onChange }: { name: string; label: string; value: string; children: ReactNode; error?: string; description?: ReactNode; onChange?: (v: string) => void }) {
  const id = useId();
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} name={name} defaultValue={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined}>
        {children}
      </NativeSelect>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}

function ShareFields({ teams, projects, v, e }: { teams: Opt[]; projects: Opt[]; v: Record<string, string>; e: Record<string, string> }) {
  const [team, setTeam] = useState(v.teamId ?? "");
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Sel name="visibility" label="Who can see it" value={v.visibility ?? "private"} error={e.visibility} description="Private items never appear in team views or team AI.">
        <NativeSelectOption value="private">Only me</NativeSelectOption>
        {team ? <NativeSelectOption value="team">My team</NativeSelectOption> : null}
        <NativeSelectOption value="workspace">Everyone in the workspace</NativeSelectOption>
      </Sel>
      <Sel name="teamId" label="Team" value={team} onChange={setTeam} error={e.teamId}>
        <NativeSelectOption value="">No team</NativeSelectOption>
        {teams.map((t) => (
          <NativeSelectOption key={t.id} value={t.id}>
            {t.name}
          </NativeSelectOption>
        ))}
      </Sel>
      <Sel name="projectId" label="Project (optional)" value={v.projectId ?? ""} error={e.projectId}>
        <NativeSelectOption value="">None</NativeSelectOption>
        {projects.map((p) => (
          <NativeSelectOption key={p.id} value={p.id}>
            {p.name}
          </NativeSelectOption>
        ))}
      </Sel>
    </div>
  );
}

type Mode = "link" | "note" | "manual" | "pdf";

/** Save a link, a quick note, a book or course, or a PDF (FR-032, FR-037). */
export function CaptureForm({ slug, teams, projects, onboarding, initial }: { slug: string; teams: Opt[]; projects: Opt[]; onboarding?: { nextStep: string }; initial?: Record<string, string> }) {
  const [state, action] = useActionState<LibState, FormData>(captureLearningAction, {});
  const [mode, setMode] = useState<Mode>(initial?.url || !initial?.notes ? "link" : "note");
  const v = state.values ?? initial ?? {};
  const e = state.fieldErrors ?? {};
  const notesId = useId();
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <WorkspaceField slug={slug} />
      {onboarding ? (
        <>
          <input type="hidden" name="next" value="onboarding" />
          <input type="hidden" name="nextStep" value={onboarding.nextStep} />
        </>
      ) : null}
      <ToggleGroup type="single" variant="outline" size="sm" value={mode} onValueChange={(m) => m && setMode(m as Mode)} aria-label="What are you saving?">
        <ToggleGroupItem value="link">Link</ToggleGroupItem>
        <ToggleGroupItem value="note">Quick note</ToggleGroupItem>
        <ToggleGroupItem value="manual">Book or course</ToggleGroupItem>
        <ToggleGroupItem value="pdf">PDF</ToggleGroupItem>
      </ToggleGroup>
      <FormError error={state.error} />
      <FieldGroup>
        {mode === "link" ? <TextField name="url" label="Link" type="url" inputMode="url" placeholder="https://…" defaultValue={v.url} error={e.url} description="TrueZehn reads the page so you can highlight and summarise it." /> : null}
        {mode === "pdf" ? (
          <Field data-invalid={e.pdf ? true : undefined}>
            <FieldLabel htmlFor={`${notesId}-pdf`}>PDF file (up to 5 MB)</FieldLabel>
            <input id={`${notesId}-pdf`} name="pdf" type="file" accept="application/pdf" className="text-sm file:mr-3 file:rounded-md file:border file:bg-transparent file:px-3 file:py-1.5" />
            {e.pdf ? <FieldError>{e.pdf}</FieldError> : null}
          </Field>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="title" label={mode === "note" ? "Title (optional)" : mode === "manual" ? "Title" : "Title (optional, read from the page)"} maxLength={200} defaultValue={v.title} error={e.title} />
          {mode === "manual" ? (
            <Sel name="type" label="Type" value={v.type ?? "book"}>
              {learningTypes
                .filter((t) => t !== "note" && t !== "pdf")
                .map((t) => (
                  <NativeSelectOption key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </NativeSelectOption>
                ))}
            </Sel>
          ) : mode === "note" ? (
            <input type="hidden" name="type" value="note" />
          ) : (
            <TextField name="topics" label="Topics (comma separated)" placeholder="ai, onboarding" defaultValue={v.topics} />
          )}
          {mode === "manual" ? <TextField name="author" label="Author or provider" maxLength={120} defaultValue={v.author} /> : null}
          {mode === "manual" || mode === "note" ? <TextField name="topics" label="Topics (comma separated)" placeholder="ai, onboarding" defaultValue={v.topics} /> : null}
        </div>
        <Field>
          <FieldLabel htmlFor={notesId}>{mode === "note" ? "Note" : "Your notes (optional)"}</FieldLabel>
          <Textarea id={notesId} name="notes" rows={mode === "note" ? 5 : 2} maxLength={20000} defaultValue={v.notes} placeholder={mode === "note" ? "What did you learn?" : undefined} />
        </Field>
        <ShareFields teams={teams} projects={projects} v={v} e={e} />
        <Sel name="status" label="Status" value={v.status ?? (mode === "note" ? "completed" : "inbox")}>
          <NativeSelectOption value="inbox">Inbox (read later)</NativeSelectOption>
          <NativeSelectOption value="reading">Reading now</NativeSelectOption>
          <NativeSelectOption value="completed">Completed</NativeSelectOption>
        </Sel>
      </FieldGroup>
      <PendingButton className="self-start" pendingLabel={mode === "link" ? "Reading the page…" : "Saving…"}>
        {onboarding ? "Save and continue" : "Save to library"}
      </PendingButton>
    </form>
  );
}

export function CaptureDialog({ slug, teams, projects }: { slug: string; teams: Opt[]; projects: Opt[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm">
          <PlusIcon data-icon="inline-start" />
          Save to library
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Save to library</DialogTitle>
          <DialogDescription>A link, a note, a book or course, or a PDF. Private unless you share it.</DialogDescription>
        </DialogHeader>
        <CaptureForm slug={slug} teams={teams} projects={projects} />
      </DialogContent>
    </Dialog>
  );
}

function useOpResult(state: LibState, after?: () => void) {
  const router = useRouter();
  const last = useRef<LibState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      if (state.message) toast.success(state.message);
      after?.();
      router.refresh();
    } else if (state.error && !state.fieldErrors) toast.error(state.error);
  }, [state, router, after]);
}

/** A one-button operation on an item. */
export function LibOp({ slug, itemId, op, fields = {}, children, variant = "outline", confirmText }: { slug: string; itemId: string; op: string; fields?: Record<string, string>; children: ReactNode; variant?: "outline" | "ghost" | "default"; confirmText?: string }) {
  const [state, action] = useActionState<LibState, FormData>(libraryOpAction, {});
  useOpResult(state);
  return (
    <form action={action} className="contents" onSubmit={(e) => confirmText && !confirm(confirmText) && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="op" value={op} />
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <PendingButton size="sm" variant={variant}>
        {children}
      </PendingButton>
    </form>
  );
}

export function ItemEditForm({ slug, item, teams, projects }: { slug: string; item: { id: string; title: string; author: string | null; type: LearningType; topics: string[]; visibility: string; teamId: string | null; projectId: string | null; notes: string | null }; teams: Opt[]; projects: Opt[] }) {
  const [state, action] = useActionState<LibState, FormData>(updateItemAction, {});
  useOpResult(state);
  const notesId = useId();
  const v = state.values ?? { title: item.title, author: item.author ?? "", type: item.type, topics: item.topics.join(", "), visibility: item.visibility, teamId: item.teamId ?? "", projectId: item.projectId ?? "", notes: item.notes ?? "" };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="itemId" value={item.id} />
      <FormError error={state.error} />
      <TextField name="title" label="Title" maxLength={200} defaultValue={v.title} error={e.title} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="author" label="Author or source" maxLength={120} defaultValue={v.author} />
        <Sel name="type" label="Type" value={v.type}>
          {learningTypes.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {TYPE_LABELS[t]}
            </NativeSelectOption>
          ))}
        </Sel>
      </div>
      <TextField name="topics" label="Topics (comma separated)" defaultValue={v.topics} />
      <Field>
        <FieldLabel htmlFor={notesId}>{item.type === "note" ? "Note" : "Your notes"}</FieldLabel>
        <Textarea id={notesId} name="notes" rows={item.type === "note" ? 6 : 3} maxLength={20000} defaultValue={v.notes} />
      </Field>
      <ShareFields teams={teams} projects={projects} v={v} e={e} />
      <PendingButton size="sm" variant="outline" className="self-start" pendingLabel="Saving…">
        Save details
      </PendingButton>
    </form>
  );
}

/**
 * Reader with highlights (FR-038): select text in the reader and click Highlight.
 * The selection must come from inside the reader.
 */
export function Reader({ slug, itemId, paragraphs, canHighlight }: { slug: string; itemId: string; paragraphs: string[]; canHighlight: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState("");
  const [state, action] = useActionState<LibState, FormData>(async (p, fd) => {
    const r = await libraryOpAction(p, fd);
    if (r.ok) setQuote("");
    return r;
  }, {});
  useOpResult(state);
  const noteId = useId();
  const capture = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !ref.current || !ref.current.contains(sel.anchorNode)) return;
    setQuote(sel.toString().trim().slice(0, 1000));
  };
  return (
    <div className="flex flex-col gap-4">
      <div ref={ref} onMouseUp={canHighlight ? capture : undefined} onKeyUp={canHighlight ? capture : undefined} className="flex max-w-prose flex-col gap-4 font-serif text-[1.05rem] leading-relaxed" aria-label="Item text">
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      {canHighlight ? (
        <form action={action} className="sticky bottom-2 flex flex-col gap-2 rounded-lg border bg-background/95 p-3 shadow-sm backdrop-blur">
          <WorkspaceField slug={slug} />
          <input type="hidden" name="itemId" value={itemId} />
          <input type="hidden" name="op" value="highlight" />
          <input type="hidden" name="quote" value={quote} />
          {quote ? (
            <>
              <blockquote className="line-clamp-3 border-l-2 border-attention pl-3 text-sm">{quote}</blockquote>
              <Field>
                <FieldLabel htmlFor={noteId} className="sr-only">
                  Note on this highlight
                </FieldLabel>
                <Textarea id={noteId} name="note" rows={1} placeholder="Add a note (optional)" maxLength={1000} />
              </Field>
              <div className="flex gap-2">
                <PendingButton size="sm">
                  <HighlighterIcon data-icon="inline-start" />
                  Save highlight
                </PendingButton>
                <Button type="button" size="sm" variant="ghost" onClick={() => setQuote("")}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <HighlighterIcon className="size-3.5" aria-hidden />
              Select text above to highlight it, or paste a passage here:
              <button type="button" className="underline underline-offset-4" onClick={async () => setQuote((await navigator.clipboard.readText().catch(() => "")).trim().slice(0, 1000))}>
                paste
              </button>
            </p>
          )}
        </form>
      ) : null}
    </div>
  );
}

export function ReflectionForm({ slug, itemId, existing, canShare }: { slug: string; itemId: string; existing?: { id: string; body: string; shared: boolean }; canShare: boolean }) {
  const [k, setK] = useState(0);
  const [state, action] = useActionState<LibState, FormData>(async (p, fd) => {
    const r = await libraryOpAction(p, fd);
    if (r.ok && !existing) setK((n) => n + 1);
    return r;
  }, {});
  useOpResult(state);
  const id = useId();
  return (
    <form key={k} action={action} noValidate className="flex flex-col gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="op" value="reflection" />
      {existing ? <input type="hidden" name="target" value={existing.id} /> : null}
      <Field data-invalid={state.fieldErrors?.body ? true : undefined}>
        <FieldLabel htmlFor={id}>{existing ? "Edit reflection" : "Reflection"}</FieldLabel>
        <Textarea id={id} name="body" rows={3} maxLength={5000} defaultValue={existing?.body} placeholder="What will you do differently? What surprised you?" />
        {state.fieldErrors?.body ? <FieldError>{state.fieldErrors.body}</FieldError> : null}
      </Field>
      {canShare ? (
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Checkbox name="shared" defaultChecked={existing?.shared ?? false} />
          Share with people who can see this item (private by default)
        </Label>
      ) : (
        <p className="text-xs text-muted-foreground">Reflections on private items stay private.</p>
      )}
      <PendingButton size="sm" variant="outline" className="self-start">
        <NotebookPenIcon data-icon="inline-start" />
        Save reflection
      </PendingButton>
    </form>
  );
}

export function SummaryEditor({ slug, itemId, summary, keyIdeas }: { slug: string; itemId: string; summary: string; keyIdeas: string[] }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<LibState, FormData>(async (p, fd) => {
    const r = await libraryOpAction(p, fd);
    if (r.ok) setOpen(false);
    return r;
  }, {});
  useOpResult(state);
  const sId = useId();
  const kId = useId();
  if (!open)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Edit summary
      </Button>
    );
  return (
    <form action={action} className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="op" value="summary" />
      <Field>
        <FieldLabel htmlFor={sId}>Summary</FieldLabel>
        <Textarea id={sId} name="summary" rows={4} maxLength={2000} defaultValue={summary} />
      </Field>
      <Field>
        <FieldLabel htmlFor={kId}>Key ideas (one per line)</FieldLabel>
        <Textarea id={kId} name="keyIdeas" rows={4} defaultValue={keyIdeas.join("\n")} />
      </Field>
      <div className="flex gap-2">
        <PendingButton size="sm">Save summary</PendingButton>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function SummarizeButton({ slug, itemId, label, note }: { slug: string; itemId: string; label: string; note?: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <div className="flex flex-col gap-1">
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const r = await summarizeAction(slug, itemId);
            toast[r.ok ? "success" : "info"](r.message);
            router.refresh();
          })
        }
      >
        {busy ? <Spinner data-icon="inline-start" /> : <SparklesIcon data-icon="inline-start" />}
        {busy ? "Summarising…" : label}
      </Button>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

export function GoalLinkForm({ slug, itemId, goals }: { slug: string; itemId: string; goals: { id: string; title: string }[] }) {
  const [state, action] = useActionState<LibState, FormData>(libraryOpAction, {});
  useOpResult(state);
  const id = useId();
  if (!goals.length) return <p className="text-xs text-muted-foreground">No goals you can link to yet.</p>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="op" value="goal.link" />
      <Field className="min-w-48 flex-1">
        <FieldLabel htmlFor={id}>Link to a goal</FieldLabel>
        <NativeSelect id={id} name="target">
          {goals.map((g) => (
            <NativeSelectOption key={g.id} value={g.id}>
              {g.title}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <PendingButton size="sm" variant="outline">
        <LinkIcon data-icon="inline-start" />
        Link
      </PendingButton>
      {state.fieldErrors?.goalId ? <p className="w-full text-xs text-destructive">{state.fieldErrors.goalId}</p> : null}
    </form>
  );
}

export function ReadingGoalForm({ slug, goal }: { slug: string; goal: { period: "week" | "month"; target: number; streaks: boolean } | null }) {
  const [state, action] = useActionState<LibState, FormData>(libraryOpAction, {});
  useOpResult(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="itemId" value="" />
      <input type="hidden" name="op" value="reading-goal" />
      <div className="grid grid-cols-2 gap-3">
        <TextField name="target" label="Items" type="number" min={1} max={50} defaultValue={String(goal?.target ?? 1)} error={state.fieldErrors?.target} />
        <Sel name="period" label="Every" value={goal?.period ?? "week"}>
          <NativeSelectOption value="week">Week</NativeSelectOption>
          <NativeSelectOption value="month">Month</NativeSelectOption>
        </Sel>
      </div>
      <Label className="flex items-center gap-2 text-sm font-normal">
        <Checkbox name="streaks" defaultChecked={goal?.streaks ?? false} />
        Show streaks (optional; a missed period never resets your best)
      </Label>
      <div className="flex gap-2">
        <PendingButton size="sm" variant="outline">
          {goal ? "Save reading goal" : "Set a reading goal"}
        </PendingButton>
        {goal ? (
          <Button type="submit" name="off" value="1" size="sm" variant="ghost">
            Turn off
          </Button>
        ) : null}
      </div>
    </form>
  );
}
