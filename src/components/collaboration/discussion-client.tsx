"use client";

import { AtSignIcon, SmilePlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { commentAction, reactionAction, type DiscussState } from "@/server/collaboration/actions";
import type { ReactionSummary } from "@/server/collaboration/rules";
import { REACTIONS } from "@/server/db/schema/collaboration";

const NAMES: Record<string, string> = { "👍": "thumbs up", "🎉": "celebrate", "❤️": "love", "👀": "looking", "🙏": "thanks", "💡": "idea" };

function useResult(state: DiscussState, onOk?: () => void) {
  const router = useRouter();
  const last = useRef<DiscussState | null>(null);
  const ok = useRef(onOk);
  useEffect(() => {
    ok.current = onOk;
  });
  useEffect(() => {
    if (state === last.current) return;
    last.current = state;
    if (state.ok) {
      if (state.message) toast.success(state.message);
      if (state.skipped?.length) toast.warning(`Not notified: ${state.skipped.join(", ")} can't see this record.`);
      ok.current?.();
      router.refresh();
    } else if (state.error) toast.error(state.error);
  }, [state, router]);
}

/** Reactions (FR-023): toggle buttons with counts; who reacted is in the title and the accessible name. */
export function ReactionBar({ slug, targetType, targetId, summaries, canReact, label }: { slug: string; targetType: string; targetId: string; summaries: ReactionSummary[]; canReact: boolean; label: string }) {
  const [state, action, pending] = useActionState<DiscussState, FormData>(reactionAction, {});
  const [open, setOpen] = useState(false);
  useResult(state);
  const react = (emoji: string) => {
    const fd = new FormData();
    fd.set("workspace", slug);
    fd.set("targetType", targetType);
    fd.set("targetId", targetId);
    fd.set("emoji", emoji);
    setOpen(false);
    startTransition(() => action(fd));
  };
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`Reactions to ${label}`}>
      {summaries.map((s) => (
        <button
          key={s.emoji}
          type="button"
          onClick={() => react(s.emoji)}
          disabled={!canReact || pending}
          aria-pressed={s.mine}
          aria-label={`${NAMES[s.emoji]}, ${s.count}: ${s.names.join(", ")}`}
          title={s.names.join(", ")}
          className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-2 text-sm tabular-nums outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60", s.mine && "border-primary bg-primary/10")}
        >
          <span aria-hidden>{s.emoji}</span>
          {s.count}
        </button>
      ))}
      {canReact ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Add a reaction to ${label}`} disabled={pending}>
              <SmilePlusIcon />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-1" align="start">
            <div className="flex gap-1" role="group" aria-label="Choose a reaction">
              {REACTIONS.map((e) => (
                <button key={e} type="button" onClick={() => react(e)} aria-label={NAMES[e]} className="rounded p-1.5 text-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                  {e}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}

type Candidate = { memberId: string; name: string; username: string | null };

/**
 * Comment or reply box. "Mention" inserts @username at the cursor; anyone mentioned who can't see
 * the record isn't notified (the result says so).
 */
export function CommentForm({ slug, targetType, targetId, parentId, candidates, label, onDone, autoFocus }: { slug: string; targetType: string; targetId: string; parentId?: string; candidates: Candidate[]; label: string; onDone?: () => void; autoFocus?: boolean }) {
  const [state, action] = useActionState<DiscussState, FormData>(commentAction, {});
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  useResult(state, () => {
    form.current?.reset();
    onDone?.();
  });
  const insert = (username: string) => {
    const el = box.current;
    if (!el) return;
    const at = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, at);
    const pre = before && !/\s$/.test(before) ? " " : "";
    el.value = `${before}${pre}@${username} ${el.value.slice(at)}`;
    setOpen(false);
    el.focus();
  };
  const people = candidates.filter((c) => c.username);
  return (
    <form ref={form} action={action} className="flex flex-col gap-2">
      <WorkspaceField slug={slug} />
      <input type="hidden" name="targetType" value={targetType} />
      <input type="hidden" name="targetId" value={targetId} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Textarea ref={box} id={id} name="body" rows={parentId ? 2 : 3} maxLength={4000} required placeholder={parentId ? "Write a reply…" : "Add a comment. Type @username to mention someone."} autoFocus={autoFocus} aria-invalid={state.fieldErrors?.body ? true : undefined} aria-describedby={state.fieldErrors?.body ? `${id}-err` : undefined} />
      {state.fieldErrors?.body ? (
        <p id={`${id}-err`} className="text-sm text-destructive">
          {state.fieldErrors.body}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <PendingButton size="sm" pendingLabel="Posting…">
          {parentId ? "Reply" : "Comment"}
        </PendingButton>
        {people.length ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant="ghost">
                <AtSignIcon data-icon="inline-start" />
                Mention
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="max-h-64 w-64 overflow-y-auto p-1">
              <ul className="flex flex-col" aria-label="People">
                {people.map((p) => (
                  <li key={p.memberId}>
                    <button type="button" onClick={() => insert(p.username!)} className="flex w-full flex-col rounded px-2 py-1 text-left text-sm hover:bg-accent">
                      <span>{p.name}</span>
                      <span className="text-xs text-muted-foreground">@{p.username}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        ) : null}
        {onDone ? (
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Reply, edit and delete controls under a comment. */
export function CommentControls({ slug, targetType, targetId, commentId, body, isTop, mine, canModerate, canWrite, candidates }: { slug: string; targetType: string; targetId: string; commentId: string; body: string; isTop: boolean; mine: boolean; canModerate: boolean; canWrite: boolean; candidates: Candidate[] }) {
  const [mode, setMode] = useState<"none" | "reply" | "edit">("none");
  const [state, action] = useActionState<DiscussState, FormData>(commentAction, {});
  useResult(state, () => setMode("none"));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1">
        {canWrite && isTop ? (
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-expanded={mode === "reply"} onClick={() => setMode(mode === "reply" ? "none" : "reply")}>
            Reply
          </Button>
        ) : null}
        {mine ? (
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-expanded={mode === "edit"} onClick={() => setMode(mode === "edit" ? "none" : "edit")}>
            Edit
          </Button>
        ) : null}
        {mine || canModerate ? (
          <form action={action} onSubmit={(e) => !confirm("Delete this comment?") && e.preventDefault()}>
            <WorkspaceField slug={slug} />
            <input type="hidden" name="op" value="delete" />
            <input type="hidden" name="commentId" value={commentId} />
            <PendingButton size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive">
              Delete
            </PendingButton>
          </form>
        ) : null}
      </div>
      {mode === "reply" ? <CommentForm slug={slug} targetType={targetType} targetId={targetId} parentId={commentId} candidates={candidates} label="Reply" onDone={() => setMode("none")} autoFocus /> : null}
      {mode === "edit" ? (
        <form action={action} className="flex flex-col gap-2">
          <WorkspaceField slug={slug} />
          <input type="hidden" name="op" value="edit" />
          <input type="hidden" name="commentId" value={commentId} />
          <label htmlFor={`edit-${commentId}`} className="sr-only">
            Edit comment
          </label>
          <Textarea id={`edit-${commentId}`} name="body" rows={3} maxLength={4000} defaultValue={body} autoFocus />
          <div className="flex gap-2">
            <PendingButton size="sm">Save</PendingButton>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("none")}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
