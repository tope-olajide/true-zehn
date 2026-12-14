"use client";

import { CopyIcon, Link2OffIcon, Share2Icon, SparklesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";
import { FormError, PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { generateRecapAction, recapOpAction, type RecapState } from "@/server/recaps/actions";

type Opt = { id: string; name: string };
export type BuilderValues = { period: string; from: string; to: string; subjectType: string; subjectId: string; audience: string };

function Sel({ name, label, value, onChange, children, description }: { name: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} name={name} value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </NativeSelect>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}

/**
 * Recap builder (UI spec §5.12): period, who it's about, audience. "Preview" reloads the page
 * with the counts it would use (a GET, nothing saved); "Generate" writes it.
 */
export function RecapBuilder({ slug, v, teams, allTeams, projects, people, kind = "recap" }: { slug: string; v: BuilderValues; teams: Opt[]; allTeams: Opt[]; projects: Opt[]; people: Opt[]; kind?: "recap" | "contribution" }) {
  const [state, action] = useActionState<RecapState, FormData>(generateRecapAction, {});
  const [f, setF] = useState(v);
  const set = (k: keyof BuilderValues) => (x: string) => setF((s) => ({ ...s, [k]: x, ...(k === "subjectType" ? { subjectId: "" } : {}) }));
  const subjectOptions = f.subjectType === "team" ? allTeams : f.subjectType === "project" ? projects : f.subjectType === "person" ? people : [];
  const router = useRouter();
  const preview = () => router.push(`/w/${slug}/recaps/${kind === "contribution" ? "contribution" : "new"}?${new URLSearchParams({ ...f, preview: "1" })}`);
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="kind" value={kind} />
      <FormError error={state.error} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Sel name="period" label="Period" value={f.period} onChange={set("period")}>
          <NativeSelectOption value="day">Today</NativeSelectOption>
          <NativeSelectOption value="week">This week</NativeSelectOption>
          <NativeSelectOption value="month">This month</NativeSelectOption>
          <NativeSelectOption value="quarter">This quarter</NativeSelectOption>
          <NativeSelectOption value="ytd">Year to date</NativeSelectOption>
          <NativeSelectOption value="year">This year</NativeSelectOption>
          <NativeSelectOption value="custom">Custom dates</NativeSelectOption>
        </Sel>
        {f.period === "custom" ? (
          <>
            <Field data-invalid={state.fieldErrors?.from ? true : undefined}>
              <FieldLabel htmlFor="r-from">From</FieldLabel>
              <Input id="r-from" name="from" type="date" value={f.from} onChange={(e) => set("from")(e.target.value)} />
              {state.fieldErrors?.from ? <FieldError>{state.fieldErrors.from}</FieldError> : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="r-to">To</FieldLabel>
              <Input id="r-to" name="to" type="date" value={f.to} onChange={(e) => set("to")(e.target.value)} />
            </Field>
          </>
        ) : null}
      </div>
      {kind === "recap" ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Sel name="subjectType" label="About" value={f.subjectType} onChange={set("subjectType")}>
            <NativeSelectOption value="person">A person</NativeSelectOption>
            <NativeSelectOption value="team">A team</NativeSelectOption>
            <NativeSelectOption value="project">A project</NativeSelectOption>
            <NativeSelectOption value="workspace">The whole workspace</NativeSelectOption>
          </Sel>
          {subjectOptions.length ? (
            <Sel name="subjectId" label={f.subjectType === "person" ? "Person" : f.subjectType === "team" ? "Team" : "Project"} value={f.subjectId} onChange={set("subjectId")}>
              {f.subjectType === "person" ? <NativeSelectOption value="">Me</NativeSelectOption> : <NativeSelectOption value="">Choose…</NativeSelectOption>}
              {subjectOptions.map((o) => (
                <NativeSelectOption key={o.id} value={o.id}>
                  {o.name}
                </NativeSelectOption>
              ))}
            </Sel>
          ) : null}
          <Sel name="audience" label="Who can see it" value={f.audience} onChange={set("audience")} description="Only records this whole audience can see are counted.">
            <NativeSelectOption value="private">Only me</NativeSelectOption>
            {teams.map((t) => (
              <NativeSelectOption key={t.id} value={`team:${t.id}`}>
                {t.name}
              </NativeSelectOption>
            ))}
            <NativeSelectOption value="workspace">Everyone in the workspace</NativeSelectOption>
          </Sel>
        </div>
      ) : (
        <>
          <input type="hidden" name="subjectType" value="person" />
          <input type="hidden" name="audience" value="private" />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <PendingButton pendingLabel="Writing…">
          <SparklesIcon data-icon="inline-start" />
          {kind === "contribution" ? "Build my contribution record" : "Generate recap"}
        </PendingButton>
        <button type="button" onClick={preview} className="rounded-md border px-3 text-sm hover:bg-accent">
          Preview the numbers
        </button>
      </div>
    </form>
  );
}

export function ReflectionEditor({ slug, recapId, value }: { slug: string; recapId: string; value: string }) {
  const [state, action] = useActionState<RecapState, FormData>(recapOpAction, {});
  const router = useRouter();
  const last = useRef<RecapState | null>(null);
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  return (
    <form action={action} className="flex flex-col gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="recapId" value={recapId} />
      <input type="hidden" name="op" value="reflection" />
      <label htmlFor="recap-reflection" className="text-sm font-medium">
        Your reflection (written by you, shown as yours)
      </label>
      <Textarea id="recap-reflection" name="reflection" rows={4} maxLength={5000} defaultValue={value} placeholder="What are you proud of? What would you do differently?" />
      <PendingButton size="sm" variant="outline" className="self-start">
        Save reflection
      </PendingButton>
    </form>
  );
}

export function DeleteRecap({ slug, recapId }: { slug: string; recapId: string }) {
  const [, action] = useActionState<RecapState, FormData>(recapOpAction, {});
  return (
    <form action={action} onSubmit={(e) => !confirm("Delete this recap?") && e.preventDefault()}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="recapId" value={recapId} />
      <input type="hidden" name="op" value="delete" />
      <PendingButton size="sm" variant="ghost" className="text-destructive">
        Delete
      </PendingButton>
    </form>
  );
}

export function RegenerateRecap({ slug, recapId, hidden }: { slug: string; recapId: string; hidden: Record<string, string> }) {
  const [, action] = useActionState<RecapState, FormData>(generateRecapAction, {});
  return (
    <form action={action}>
      <WorkspaceField slug={slug} />
      <input type="hidden" name="recapId" value={recapId} />
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <PendingButton size="sm" variant="outline" pendingLabel="Writing…">
        <SparklesIcon data-icon="inline-start" />
        Regenerate
      </PendingButton>
    </form>
  );
}

/**
 * Share link (FR-059): a read-only snapshot at /r/<token>. Creating one asks first, because anyone
 * with the link can read it; turning it off stops the link at once.
 */
const noop = () => () => {};
export function ShareRecap({ slug, recapId, token, isContribution }: { slug: string; recapId: string; token: string | null; isContribution: boolean }) {
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => "");
  const [state, action] = useActionState<RecapState, FormData>(recapOpAction, {});
  const [open, setOpen] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const op = useRef<HTMLInputElement>(null);
  const last = useRef<RecapState | null>(null);
  const router = useRouter();
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Saved");
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
  // After a share or unshare the action result wins; otherwise the stored token.
  const current = state.token !== undefined ? state.token : token;
  const url = current ? `${origin}/r/${current}` : null;
  const submit = (o: "share" | "unshare") => {
    if (op.current) op.current.value = o;
    form.current?.requestSubmit();
  };
  return (
    <form ref={form} action={action} className="flex flex-col gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="recapId" value={recapId} />
      <input ref={op} type="hidden" name="op" value="share" />
      {url ? (
        <>
          <label htmlFor="recap-share-url" className="text-sm font-medium">
            Read-only link
          </label>
          <div className="flex flex-wrap gap-2">
            <Input id="recap-share-url" readOnly value={url} className="min-w-64 flex-1 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                navigator.clipboard
                  .writeText(url)
                  .then(() => toast.success("Link copied"))
                  .catch(() => toast.error("Couldn't copy. Select the link and copy it."))
              }
            >
              <CopyIcon data-icon="inline-start" />
              Copy link
            </Button>
            <Button asChild size="sm" variant="ghost">
              <a href={url} target="_blank" rel="noreferrer">
                Open
              </a>
            </Button>
            <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => submit("unshare")}>
              <Link2OffIcon data-icon="inline-start" />
              Stop sharing
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">A frozen copy: titles and text only, no links into the workspace. It updates when you regenerate or edit your reflection.</p>
        </>
      ) : (
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogTrigger asChild>
            <Button type="button" size="sm" variant="outline" className="self-start">
              <Share2Icon data-icon="inline-start" />
              Create share link
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Share a read-only copy?</AlertDialogTitle>
              <AlertDialogDescription>
                Anyone with the link can read this {isContribution ? "contribution record" : "recap"}: the numbers, the story, the titles of the moments and your reflection. It doesn&apos;t give access to the workspace. You can turn the link off at any time.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setOpen(false);
                  submit("share");
                }}
              >
                Create link
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </form>
  );
}
